const { Client, LocalAuth } = require('whatsapp-web.js');
const qrcode = require('qrcode-terminal');
const cron = require('node-cron');
const dotenv = require('dotenv');
const fs = require('fs');

dotenv.config();

// Configuration spécifique pour Railway
const client = new Client({
    authStrategy: new LocalAuth({
        dataPath: '/app/.wwebjs_auth' // Persistant sur Railway
    }),
    puppeteer: {
        headless: true,
        args: [
            '--no-sandbox',
            '--disable-setuid-sandbox',
            '--disable-dev-shm-usage',
            '--disable-accelerated-2d-canvas',
            '--disable-gpu'
        ]
    }
});

// Afficher le QR code dans les logs (Railway les capture)
client.on('qr', qr => {
    console.log('=== SCANNEZ CE QR CODE AVEC WHATSAPP ===');
    qrcode.generate(qr, { small: true });
    console.log('=========================================');
});

// Lire les utilisateurs depuis Supabase (ou users.json)
async function getUsersFromSupabase() {
    // Option 1 : Depuis Supabase (recommandé pour scaling)
    const SUPABASE_URL = process.env.SUPABASE_URL;
    const SUPABASE_KEY = process.env.SUPABASE_KEY;
    
    if (SUPABASE_URL && SUPABASE_KEY) {
        const response = await fetch(
            `${SUPABASE_URL}/rest/v1/tontines?select=*,users(name,phone)&status=eq.active`,
            {
                headers: {
                    'apikey': SUPABASE_KEY,
                    'Authorization': `Bearer ${SUPABASE_KEY}`
                }
            }
        );
        const data = await response.json();
        
        return data.map(t => ({
            name: t.users.name,
            phone: t.users.phone,
            current: t.current_amount,
            target: t.total_target,
            progress: Math.round((t.current_amount / t.total_target) * 100),
            dashboard_url: `https://tontine-frontend.netlify.app/?phone=${t.users.phone}`,
            payment_number: process.env.PAYMENT_NUMBER || "97XXXXXX"
        }));
    }
    
    // Option 2 : Fallback vers users.json
    try {
        const data = fs.readFileSync('users.json', 'utf8');
        return JSON.parse(data);
    } catch (err) {
        console.error('❌ Erreur lecture users.json:', err);
        return [];
    }
}

// Envoyer un message
async function sendReminder(user) {
    const phoneId = `${user.phone}@c.us`;
    const message = `🌟 BONJOUR ${user.name} !

📊 Épargne TONTINE.BJ :
💰 ${user.current} / ${user.target} FCFA (${user.progress}%)

👉 Voir ma jauge :
${user.dashboard_url}

👉 Payer : MTN/Moov ${user.payment_number}
(dis-moi quand c'est fait)`;

    try {
        await client.sendMessage(phoneId, message);
        console.log(`✅ Message envoyé à ${user.name} (${user.phone})`);
        return true;
    } catch (error) {
        console.error(`❌ Erreur pour ${user.name}:`, error.message);
        return false;
    }
}

client.on('ready', async () => {
    console.log('✅ WhatsApp Bot connecté et prêt !');
    console.log('📅 Les rappels seront envoyés à 8h00 chaque matin');
    console.log('⏰ Heure UTC:', new Date().toISOString());
    
    // Planifier à 8h00 (heure locale du serveur)
    // Railway est en UTC, donc 8h00 UTC = 9h00 Bénin
    // Ajuste selon ton besoin
    cron.schedule('0 8 * * *', async () => {
        console.log('⏰ 8h00 UTC - Envoi des rappels...');
        const users = await getUsersFromSupabase();
        
        if (users.length === 0) {
            console.log('⚠️ Aucun utilisateur trouvé');
            return;
        }
        
        for (const user of users) {
            await sendReminder(user);
            await new Promise(r => setTimeout(r, 2000));
        }
        
        console.log('📨 Tous les rappels ont été envoyés !');
    });
    
    console.log('✅ Planification activée');
});

client.initialize();
console.log('🚀 Démarrage du bot WhatsApp...');
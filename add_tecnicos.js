const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.db');


// eles ganham id ao darem /start, voce tem que pegar e adicionar
const tecnicos = [
   { id: 'ID_DO_TECNICO1', nome: 'João Silva' },
   { id: 'ID_DO_TECNICO2', nome: 'Maria Santos' },
   { id: 'ID_DO_TECNICO3', nome: 'Pedro Oliveira' },
];

// Adicionar suporte 
const suportes = [
  // { id: 'ID_DO_SUPORTE1', nome: 'Carlos Suporte' },
];

console.log("👥 Adicionando técnicos e suportes...\n");

db.serialize(() => {
  // Adicionar técnicos
  tecnicos.forEach(t => {
    db.run(
      `INSERT OR IGNORE INTO usuarios (telegram_id, nome, tipo) VALUES (?, ?, 'campo')`,
      [t.id, t.nome],
      function(err) {
        if (err) {
          console.log(`❌ Erro ao adicionar ${t.nome}:`, err.message);
        } else if (this.changes > 0) {
          console.log(`✅ Técnico ${t.nome} adicionado (ID: ${t.id})`);
        } else {
          console.log(`ℹ️ Técnico ${t.nome} já existe`);
        }
      }
    );
  });

  // Adicionar suportes
  suportes.forEach(s => {
    db.run(
      `INSERT OR IGNORE INTO usuarios (telegram_id, nome, tipo) VALUES (?, ?, 'suporte')`,
      [s.id, s.nome],
      function(err) {
        if (err) {
          console.log(`❌ Erro ao adicionar ${s.nome}:`, err.message);
        } else if (this.changes > 0) {
          console.log(`✅ Suporte ${s.nome} adicionado (ID: ${s.id})`);
        } else {
          console.log(`ℹ️ Suporte ${s.nome} já existe`);
        }
      }
    );
  });

  setTimeout(() => {
    console.log("\n📊 Todos os usuários:");
    db.all("SELECT * FROM usuarios ORDER BY tipo, nome", (err, rows) => {
      console.log("=".repeat(60));
      
      // Agrupa por tipo
      const admin = rows.filter(r => r.tipo === 'admin');
      const suporte = rows.filter(r => r.tipo === 'suporte');
      const campo = rows.filter(r => r.tipo === 'campo');
      
      if (admin.length > 0) {
        console.log("\n👑 ADMIN:");
        admin.forEach(r => console.log(`   - ${r.nome} (${r.telegram_id})`));
      }
      
      if (suporte.length > 0) {
        console.log("\n🛠 SUPORTE:");
        suporte.forEach(r => console.log(`   - ${r.nome} (${r.telegram_id})`));
      }
      
      if (campo.length > 0) {
        console.log("\n👷 TÉCNICOS:");
        campo.forEach(r => console.log(`   - ${r.nome} (${r.telegram_id})`));
      }
      
      console.log("\n" + "=".repeat(60));
      console.log(`Total: ${rows.length} usuários`);
      
      db.close();
    });
  }, 1000);
});
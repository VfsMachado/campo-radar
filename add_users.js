const sqlite3 = require('sqlite3').verbose();

// Conecta ao banco de dados
const db = new sqlite3.Database('./database.db');


const usuarios = [
  { id: '983492108', nome: 'Admin', tipo: 'admin' }, // Você já é admin
  // Adicione aqui os técnicos e suportes
  // { id: 'ID_DO_TECNICO1', nome: 'João Silva', tipo: 'campo' },
  // { id: 'ID_DO_TECNICO2', nome: 'Maria Santos', tipo: 'campo' },
  // { id: 'ID_DO_SUPORTE1', nome: 'Carlos Suporte', tipo: 'suporte' },
];

console.log("📝 Adicionando usuários...\n");

db.serialize(() => {
 
  db.all("SELECT * FROM usuarios", (err, rows) => {
    if (err) {
      console.error("Erro ao consultar usuários:", err);
    } else {
      console.log("📋 Usuários atuais no banco:");
      if (rows.length === 0) {
        console.log("   Nenhum usuário cadastrado ainda.");
      } else {
        rows.forEach(r => console.log(`   - ${r.nome} (${r.tipo}): ${r.telegram_id}`));
      }
      console.log("");
    }
  });

  // Adiciona cada usuário
  usuarios.forEach(u => {
    db.run(
      `INSERT OR IGNORE INTO usuarios (telegram_id, nome, tipo) VALUES (?, ?, ?)`,
      [u.id, u.nome, u.tipo],
      function(err) {
        if (err) {
          console.log(`❌ Erro ao adicionar ${u.nome}:`, err.message);
        } else if (this.changes > 0) {
          console.log(`✅ ${u.nome} adicionado como ${u.tipo}`);
        } else {
          console.log(`ℹ️ ${u.nome} já existe no banco`);
        }
      }
    );
  });
  

  setTimeout(() => {
    console.log("\n📊 Verificando resultado final:");
    db.all("SELECT * FROM usuarios ORDER BY tipo, nome", (err, rows) => {
      if (err) {
        console.error("Erro:", err);
      } else {
        console.log("\n📋 Usuários cadastrados:");
        console.log("=".repeat(50));
        
        // Agrupa por tipo
        const admin = rows.filter(r => r.tipo === 'admin');
        const suporte = rows.filter(r => r.tipo === 'suporte');
        const campo = rows.filter(r => r.tipo === 'campo');
        
        if (admin.length > 0) {
          console.log("\n👑 ADMIN:");
          admin.forEach(r => console.log(`   - ${r.nome} (ID: ${r.telegram_id})`));
        }
        
        if (suporte.length > 0) {
          console.log("\n🛠 SUPORTE:");
          suporte.forEach(r => console.log(`   - ${r.nome} (ID: ${r.telegram_id})`));
        }
        
        if (campo.length > 0) {
          console.log("\n👷 TÉCNICOS:");
          campo.forEach(r => console.log(`   - ${r.nome} (ID: ${r.telegram_id})`));
        }
        
        console.log("\n" + "=".repeat(50));
        console.log(`Total: ${rows.length} usuários`);
      }
      db.close();
    });
  }, 1000);
});
const sqlite3 = require('sqlite3').verbose();
const db = new sqlite3.Database('./database.db');

console.log("🧹 Limpando usuários duplicados...\n");

db.serialize(() => {
  // Mostrar usuários atuais
  db.all("SELECT * FROM usuarios ORDER BY tipo", (err, rows) => {
    console.log("📋 Usuários antes da limpeza:");
    rows.forEach(r => console.log(`   - ${r.nome} (${r.tipo}): ${r.telegram_id}`));
    console.log("");
  });

 
  db.run(
    `DELETE FROM usuarios WHERE telegram_id = 'SEU_ID_AQUI'`,
    function(err) {
      if (err) {
        console.log("❌ Erro ao remover:", err);
      } else if (this.changes > 0) {
        console.log(`✅ Removida entrada com 'SEU_ID_AQUI'`);
      }
    }
  );

 
  db.run(
    `UPDATE usuarios SET tipo = 'admin' WHERE telegram_id = '983492108'`,
    function(err) {
      if (err) {
        console.log("❌ Erro ao atualizar:", err);
      } else if (this.changes > 0) {
        console.log(`✅ Seu ID atualizado para admin`);
      }
    }
  );

  setTimeout(() => {
    console.log("\n📊 Resultado final:");
    db.all("SELECT * FROM usuarios ORDER BY tipo", (err, rows) => {
      console.log("\n📋 Usuários cadastrados:");
      console.log("=".repeat(50));
      
      rows.forEach(r => {
        const emoji = r.tipo === 'admin' ? '👑' : r.tipo === 'suporte' ? '🛠' : '👷';
        console.log(`${emoji} ${r.nome} (${r.tipo}): ${r.telegram_id}`);
      });
      
      console.log("=".repeat(50));
      console.log(`Total: ${rows.length} usuários`);
      
      db.close();
    });
  }, 500);
});
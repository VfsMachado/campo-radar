const sqlite3 = require('sqlite3').verbose();
const readline = require('readline');

const db = new sqlite3.Database('./database.db');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

console.log("👥 ADICIONAR NOVO USUÁRIO\n");

function perguntarTipo() {
  console.log("\n📌 Tipos disponíveis:");
  console.log("1 - 👑 Admin (acesso total)");
  console.log("2 - 🛠 Suporte (pode ver todos técnicos)");
  console.log("3 - 👷 Técnico de Campo (pode atualizar status)");
  
  rl.question("\nEscolha o tipo (1, 2 ou 3): ", (tipoOpcao) => {
    let tipo;
    switch(tipoOpcao) {
      case '1':
        tipo = 'admin';
        break;
      case '2':
        tipo = 'suporte';
        break;
      case '3':
        tipo = 'campo';
        break;
      default:
        console.log("❌ Opção inválida! Tente novamente.");
        return perguntarTipo();
    }
    
    rl.question("Digite o ID do Telegram: ", (telegramId) => {
      rl.question("Digite o nome do usuário: ", (nome) => {
        
        // Verificar se já existe
        db.get(
          "SELECT * FROM usuarios WHERE telegram_id = ?",
          [telegramId],
          (err, row) => {
            if (row) {
              console.log(`\n⚠️  Usuário com ID ${telegramId} já existe:`);
              console.log(`   Nome: ${row.nome}`);
              console.log(`   Tipo: ${row.tipo}`);
              
              rl.question("\nDeseja atualizar? (s/N): ", (resp) => {
                if (resp.toLowerCase() === 's') {
                  db.run(
                    "UPDATE usuarios SET nome = ?, tipo = ? WHERE telegram_id = ?",
                    [nome, tipo, telegramId],
                    function(err) {
                      if (err) {
                        console.log("❌ Erro ao atualizar:", err.message);
                      } else {
                        console.log(`✅ Usuário ${nome} atualizado como ${tipo}!`);
                      }
                      perguntarContinuar();
                    }
                  );
                } else {
                  perguntarContinuar();
                }
              });
            } else {
              // Inserir novo
              db.run(
                "INSERT INTO usuarios (telegram_id, nome, tipo) VALUES (?, ?, ?)",
                [telegramId, nome, tipo],
                function(err) {
                  if (err) {
                    console.log("❌ Erro ao adicionar:", err.message);
                  } else {
                    console.log(`\n✅ Usuário ${nome} adicionado como ${tipo}!`);
                    mostrarEmoji(tipo);
                  }
                  perguntarContinuar();
                }
              );
            }
          }
        );
      });
    });
  });
}

function mostrarEmoji(tipo) {
  const emojis = {
    'admin': '👑',
    'suporte': '🛠',
    'campo': '👷'
  };
  console.log(`${emojis[tipo]} Tipo: ${tipo}`);
}

function perguntarContinuar() {
  rl.question("\n📝 Deseja adicionar outro usuário? (s/N): ", (resp) => {
    if (resp.toLowerCase() === 's') {
      perguntarTipo();
    } else {
      console.log("\n📊 Usuários cadastrados:");
      db.all("SELECT * FROM usuarios ORDER BY tipo, nome", (err, rows) => {
        console.log("=".repeat(60));
        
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
        
        rl.close();
        db.close();
      });
    }
  });
}

// Iniciar
perguntarTipo();
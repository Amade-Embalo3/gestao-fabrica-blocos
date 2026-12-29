const { Pool } = require('pg')
const bcrypt = require('bcryptjs')

const pool = new Pool({
    connectionString: process.env.DATABASE_URL,
    ssl: false
})

async function inicializarBanco() {
    await pool.query(`CREATE TABLE IF NOT EXISTS trabalhadores (
        id SERIAL PRIMARY KEY,
        nome TEXT UNIQUE NOT NULL,
        cargo TEXT NOT NULL,
        senha_hash TEXT NOT NULL);
        
        CREATE TABLE IF NOT EXISTS materia_prima (
        id SERIAL PRIMARY KEY,
        nome TEXT UNIQUE NOT NULL,
        quantidade REAL NOT NULL DEFAULT 0
        );

        CREATE TABLE IF NOT EXISTS estoque_blocos (
        id SERIAL PRIMARY KEY,
        tipo TEXT UNIQUE NOT NULL,
        quantidade INTEGER NOT NULL DEFAULT 0,
        preco_unitario REAL NOT NULL
        );

        CREATE TABLE IF NOT EXISTS encomendas (
        id SERIAL PRIMARY KEY,
        codigo_pedido TEXT UNIQUE NOT NULL,
        cliente_nome TEXT NOT NULL,
        cliente_telefone TEXT NOT NULL,
        endereco_entrega TEXT NOT NULL,
        tipo_bloco TEXT NOT NULL,
        quantidade INTEGER NOT NULL,
        valor_total REAL NOT NULL,
        metodo_pagamento TEXT NOT NULL,
        referencia_pagamento TEXT UNIQUE NOT NULL,
        status TEXT NOT NULL DEFAULT 'PENDENTE',
        criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
        );
        
        ALTER TABLE encomendas ADD COLUMN IF NOT EXISTS criado_em TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP;
        
        CREATE TABLE IF NOT EXISTS frotas (
        id SERIAL PRIMARY KEY,
        matricula TEXT UNIQUE NOT NULL,
        modelo TEXT NOT NULL,
        motorista TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'DISPONIVEL'
        );

        `)
        const hashAdmin = await bcrypt.hash('Admin123', 10)
        await pool.query(`INSERT INTO trabalhadores(nome, cargo, senha_hash) VALUES ('admin','gerente',$1) ON CONFLICT DO NOTHING`, [hashAdmin]);

        await pool.query(`INSERT INTO materia_prima(nome, quantidade) VALUES ('Cimento (Kg)',2000), ('Areia (Kg)',10000) ON CONFLICT DO NOTHING`);

        await pool.query(`INSERT INTO estoque_blocos(tipo, quantidade, preco_unitario) VALUES ('Bloco 15x20x40', 1000, 150) ON CONFLICT DO NOTHING`);

        await pool.query(`INSERT INTO frotas(matricula, modelo, motorista) VALUES ('GW-10-AA', 'Mercedes-Benz', 'Mamadou'),('GB-369-BA', 'Ford', 'Hamadu') ON CONFLICT DO NOTHING`);
        
}

inicializarBanco().catch(err => console.error('Erro PostgreSQL:',err))

module.exports = pool
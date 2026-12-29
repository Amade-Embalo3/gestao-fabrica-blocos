require('dotenv').config()
const { request } = require('express')
const pool = require('./database')

async function trabalhadores() {
    const r = await pool.query("SELECT id, nome, cargo, LEFT(senha_hash, 7) AS inicio_hash, LENGTH(senha_hash) AS tamanho FROM trabalhadores")
    console.table(r.rows)
}

async function materia() {
    const r = await pool.query("SELECT nome, quantidade FROM materia_prima")
    console.table(r.rows)
}

async function estoque() {
    const r = await pool.query("SELECT * FROM estoque_blocos")
    console.table(r.rows)
}

async function encomendas() {
    const r = await pool.query("SELECT id, codigo_pedido, tipo_bloco, quantidade, status, criado_em FROM encomendas ORDER BY id")
    console.table(r.rows)
}

async function frotas() {
    const r = await pool.query("SELECT * FROM frotas ORDER BY id")
    console.table(r.rows)
}

async function corrigir() {
    await pool.query("")
    console.log("")
}

const consultas = {trabalhadores, materia, estoque, encomendas, corrigir, frotas}

async function main() {
    const nome = process.argv[2]
    const funcao = consultas[nome]

    if (!funcao) {
        console.log('Uso: node verificar.js <' + Object.keys(consultas).join(' | ') + '>')
        process.exit(0)
    }

    try {
        await funcao()
    } catch (err) {
        console.error('Erro:', err.message)
    } 

    process.exit(0)

}
main()
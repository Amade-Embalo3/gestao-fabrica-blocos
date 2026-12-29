// funcionalidade extra adicionada por Meta AI
require('dotenv').config() // essa linha carrega .env depois liga a basedados

const express = require('express')
const path = require('path')
const helmet = require('helmet')
const bcrypt = require('bcryptjs')
const jwt = require('jsonwebtoken')
const cookieParser = require('cookie-parser')
const PDFDocument = require('pdfkit')
const db = require('./database')

const { contentSecurityPolicy } = require('helmet')
const { text } = require('stream/consumers')
const { resourceUsage } = require('process')

const app = express()
const CHAVE_SECRETA_JWT = process.env.JWT_SECRET || 'chave_super_secreta_fabrica_bissau_2026'

app.use(helmet({contentSecurityPolicy: false}))
app.use(express.json())
app.use(cookieParser())
app.use(express.static('public'))

function verificarAutenticacao(cargosPermitidos = []) {
    return (req, res, next) => {
        const token = req.cookies.token_acesso
        if(!token) {
            if(req.headers.accept && req.headers.accept.includes('text/html')) {
                return res.redirect('/login')
            }
            return res.status(401).json({erro: 'Acesso negado. Faça login primeiro.'})
        }

        try{
        const dadosUtilizador = jwt.verify(token, CHAVE_SECRETA_JWT) 
        req.utilizador = dadosUtilizador

        if(cargosPermitidos.length > 0 && !cargosPermitidos.includes(dadosUtilizador.cargo)) {
            return res.status(403).json({erro: `Acesso restrito ao cargo: ${dadosUtilizador.cargo}`})
        }
        next()

        } catch(erro) {
            return res.redirect('/login')
        } 
        }
}

// Rotas publicas clientes e logins.

app.get('/login', (req, res) => res.sendFile(path.join(__dirname, 'public','login.html')))
app.get('/loja', (req, res) => res.sendFile(path.join(__dirname, 'public', 'loja.html')))
app.get('/rastrear', (req, res) => res.sendFile(path.join(__dirname, 'public', 'rastrear.html')))

// consulta produtos disponiveis na loja

app.get('/api/loja/produtos', async (req, res) => {
    try {
        const resultado = await db.query(`SELECT tipo, quantidade, preco_unitario FROM estoque_blocos`)
        res.json(resultado.rows)
    } catch (err) {
        res.status(500).json({erro:'Erro ao carregar produtos.', err})
    }
})

// cria encomenda com calculo seguro de preço no servidor

app.post('/api/loja/encomendar', async (req, res) => {
    const {cliente_nome, cliente_telefone, endereco_entrega, tipo_bloco, quantidade, metodo_pagamento, referencia_pagamento} = req.body

    if(!cliente_nome || !cliente_telefone || !endereco_entrega || !quantidade || quantidade <= 0 || !referencia_pagamento) {
        return res.status(400).json({erro: 'Preencha todos os campos e a referência da transferência.'})
    }

    try {
        const prodResultado = await db.query(`SELECT quantidade, preco_unitario FROM estoque_blocos WHERE tipo = $1`, [tipo_bloco])

        const produto = prodResultado.rows[0]

        if(!produto || produto.quantidade < quantidade) {
            return res.status(400).json({erro: 'Estoque insuficiente.'})
        }

        const pendentes = await db.query("SELECT COUNT(*) FROM encomendas WHERE cliente_telefone = $1 AND status = 'PENDENTE'", [cliente_telefone])
        if (Number(pendentes.rows[0].count) >= 3) {
            return res.status(429).json({erro: `Já tens 3 pedidos aguardando confirmação. Aguarda a validação antes de encomendar mais.`})
        }

        const valorTotalSeguro = quantidade * produto.preco_unitario
        const codigoPedido = 'PED-' + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1000).toString().padStart(3, '0')

        const sql = `INSERT INTO encomendas (codigo_pedido, cliente_nome, cliente_telefone, endereco_entrega, tipo_bloco, quantidade, valor_total, metodo_pagamento, referencia_pagamento, status) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDENTE')`

        await db.query(sql, [codigoPedido, cliente_nome, cliente_telefone, endereco_entrega, tipo_bloco, quantidade, valorTotalSeguro, metodo_pagamento, referencia_pagamento])

        res.status(201).json({mensagem: `Pedido ${codigoPedido} criado! O recibo PDF vai ser baixado.`, codigoPedido: codigoPedido})
    }catch (erro) {
        console.error(erro)
        if(erro.code === '23505') return res.status(400).json({erro: 'Referência de transferência já utilizada.'})
        res.status(500).json({erro: 'Erro ao processar encomenda.'})
    }

})

// Consulta pública de rastreio pelo código do pedido
 
app.get('/api/loja/rastrear/:codigo', async (req, res) => {
    const codigo = req.params.codigo.trim().toUpperCase()

    try {
        const resultado = await db.query(`SELECT codigo_pedido, cliente_nome, tipo_bloco, quantidade, valor_total, status, endereco_entrega FROM encomendas WHERE codigo_pedido = $1`,[codigo])

        const pedido = resultado.rows[0]
        if(!pedido) return res.status(404).json({erro: 'pedido não encontrado.'})
        res.json(pedido)
    } catch (erro) {
        res.status(500).json({erro: 'Erro ao consultar o pedido'})
    }
})

// Gera e baixa fatura / recibo oficial em PDF

app.get('/api/recibo/:codigo', async (req, res) => {
    const {codigo} = req.params
    try {
        const resultado = await db.query(`SELECT * FROM encomendas WHERE codigo_pedido = $1`, [codigo])

        const pedido = resultado.rows[0]
        if(!pedido) return res.status(404).send('Pedido não encontrado.')
        
        const doc = new PDFDocument({margin: 50})
        res.setHeader('Content-Type','application/pdf')
        res.setHeader('Content-Disposition',`attachment; filename=Recibo_${pedido.codigo_pedido}.pdf`)
        doc.pipe(res)

        doc.fontSize(20).font('Helvetica-Bold').text('FÁBRICA DE BLOCOS & MATERIAIS LDA', {
            align: 'center'
        })
        doc.fontSize(10).font('Helvetica').text('Bissau, Guiné-Bissau | tel: +245 95 572 43 18', {
            align: 'center'
        })
        doc.moveDown(2)

        doc.fontSize(14).font('Helvetica-Bold').text(`COMPROVATIVO DE ENCOMENDA: ${pedido.codigo_pedido}`)
        doc.fontSize(11).font('Helvetica').text(`Estado: ${pedido.status} | Data: ${new Date().toLocaleDateString('pt-PT')}`)
        doc.moveDown()

        doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke()
        doc.moveDown()

        doc.fontSize(12).font('Helvetica-Bold').text('DADOS DO CLIENTE E ENTREGA')

        doc.fontSize(11).font('Helvetica').text(`Cliente: ${pedido.cliente_nome} | tel: ${pedido.cliente_telefone}`)
        
        doc.text(`Endereço da Obra: ${pedido.endereco_entrega}`)
        doc.moveDown()

        doc.fontSize(12).font('Helvetica').text('DETALHES DO PEDIDO:')

        doc.fontSize(11).font('Helvetica').text(`Material: ${pedido.tipo_bloco} | Qtd: ${pedido.quantidade} un.`)

        doc.text(`Pagamento: ${pedido.metodo_pagamento} | Ref: ${pedido.referencia_pagamento}`)
        doc.moveDown()

        doc.moveTo(50, doc.y).lineTo(550, doc.y).stroke()
        doc.moveDown(0.5)
        doc.fontSize(14).font('Helvetica-Bold').text(`VALOR TOTAL: ${pedido.valor_total}XOF`, {align: 'right'})
        doc.end()

    } catch (erro) {
        console.error(erro)
        res.status(500).send('Erro ao gerar PDF')
    }
})

// AUTENTICAÇÃO (Login e Logout)

app.post('/api/login', async (req, res) => {
    const {nome, senha} = req.body
    try {
        const resultado = await db.query(`SELECT * FROM trabalhadores WHERE nome = $1`, [nome])
        const user = resultado.rows[0]

        if(!user || !(await bcrypt.compare(senha, user.senha_hash))) {
            return res.status(401).json({erro: 'Nome ou senha incorretos.'})
        }

        const token = jwt.sign({id: user.id, nome: user.nome, cargo: user.cargo}, CHAVE_SECRETA_JWT,{expiresIn: '8h'})

        res.cookie('token_acesso', token, {
            httpOnly:true,
            sameSite: 'strict',
            secure: process.env.NODE_ENV === 'production'
        })
        res.json({mensagem: 'Login efetuado!', cargo: user.cargo})
    } catch (err) {
        console.error('Erro no login: ',err)
        res.status(500).json({erro: 'Erro no login.'})
    }
})

app.post('/api/logout', (req, res) => {
    res.clearCookie('token_acesso')
    res.json({mensagem: 'Sessão encerrada.'})
})

// ROTAS DE PAGINAS INTERNAS PROTEGIDAS

app.get('/',verificarAutenticacao(), (req, res) => res.sendFile(path.join(__dirname,'public','index.html')))

app.get('/fabrica',verificarAutenticacao(['Gerente','Operador']), (req,res) => res.sendFile(path.join(__dirname, 'public','fabrica.html')))

app.get('/vendas',verificarAutenticacao(['Gerente','Financeiro']),(req,res) => res.sendFile(path.join(__dirname, 'public', 'vendas.html')))

app.get('/frotas',verificarAutenticacao(['Gerente','Logistica']), (req,res) => res.sendFile(path.join(__dirname, 'public', 'frotas.html')))

app.get('/rh',verificarAutenticacao(['Gerente']), (req,res) => res.sendFile(path.join(__dirname, 'public', 'rh.html')))

// APIS INTERNAS PROTEGIDAS (Departamentos)

// Resumo Geral
app.get('/api/resumo',verificarAutenticacao(), async (req, res) => {
    try {
        const [materias, blocos, encomendas, frotas, trabalhadores] = await Promise.all([
            db.query(`SELECT * FROM materia_prima ORDER BY id`),
            db.query(`SELECT * FROM estoque_blocos ORDER BY id`),
            db.query(`SELECT * FROM encomendas ORDER BY id`),
            db.query(`SELECT * FROM frotas ORDER BY id`),
            db.query(`SELECT * FROM trabalhadores ORDER BY id`)
        ])
        res.json({
            utilizador: req.utilizador,
            materias: materias.rows,
            blocos: blocos.rows,
            encomendas: encomendas.rows,
            frotas: frotas.rows,
            trabalhadores: trabalhadores.rows
        })
    } catch (erro) {
        console.error(erro)
        res.status(500).json({err: 'Erro ao carregar dados.'})
    }
})

// Relatórios Financeiros (Apenas Gerente)

app.get('/api/relatorios/financeiro', verificarAutenticacao(['Gerente']), async (req, res) => {
    try {
        const faturamento = await db.query(`
            SELECT COALESCE(SUM(valor_total), 0) AS total_faturado,
            COALESCE(SUM(quantidade), 0) AS blocos_vendidos FROM encomendas WHERE status In ('APROVADO', 'EM_ENTREGA', 'ENTREGUE')`
        )
        const pendente = await db.query(`
            SELECT COALESCE (SUM(valor_total),0) As total_pendente, COUNT(*) AS qtd_pendentes FROM encomendas WHERE status = 'PENDENTE'
            `) 
        res.json({faturado: faturamento.rows, pendente: pendente.rows})
        
    } catch (erro) {
        res.status(500).json({erro: 'Erro nos relatórios'})
    }
})
// vou criar um objeto que armazena meus preços em vez virem do navegador ou BD.

const precos = {'Bloco 15x20x40': 150, 'Bloco 20x30x40': 350}

 // Fábrica: Produzir Blocos
app.post('/api/fabrica/produzir', verificarAutenticacao(['Gerente','Operador','Pedreiro']), async (req, res) => {
    const {tipo, quantidadeProduzida} = req.body
    const precoUnitario = precos[tipo]
    if (precoUnitario === undefined) {
        return res.status(400).json({erro: 'Tipo de bloco desconhecidos: ' + tipo})
    }
    const cimento = quantidadeProduzida * 2
    const areia = quantidadeProduzida * 10

    try {
        const cimentoResult = await db.query(`SELECT quantidade FROM materia_prima WHERE nome ILIKE 'cimento%'`)
        console.log('DEBUG cimento necessário: ',cimento, 'linhas:', cimentoResult.rows)
        if (cimentoResult.rows.length === 0|| cimentoResult.rows[0].quantidade < cimento) {
            return res.status(400).json({erro: 'Cimento insuficiente para esta produção.'})
        }
        const areiaResult = await db.query("SELECT quantidade FROM materia_prima WHERE nome ILIKE 'Areia%'")
        if ( areiaResult.rows.length === 0 || areiaResult.rows[0].quantidade < areia) {
            return res.status(400).json({erro: 'Areia insuficiente para esta produção.'})
        }
        await db.query("UPDATE materia_prima SET quantidade = quantidade - $1 WHERE nome ILIKE 'Cimento%'",[cimento])
        await db.query("UPDATE materia_prima SET quantidade = quantidade - $1 WHERE nome ILIKE 'Areia%'", [areia])
        await db.query("INSERT INTO estoque_blocos (tipo, quantidade, preco_unitario) SELECT $1, 0, $2 WHERE NOT EXISTS (SELECT 1 FROM estoque_blocos WHERE tipo = $1)", [tipo, precoUnitario])
        await db.query("UPDATE estoque_blocos SET quantidade = quantidade + $1 WHERE tipo = $2", [quantidadeProduzida, tipo])
        res.json({mensagem: `Produção registada. ${tipo} ${quantidadeProduzida}`})

    } catch (err) {
        console.error('Erro na produção', err)
        res.status(500).json({erro: 'Erro na produção.'})
    }
})

// Fábrica: Repor Matéria-Prima

app.post('/api/fabrica/repor', verificarAutenticacao(['Gerente', 'Operador']), async (req, res) => {
    const {material, quantidade} = req.body
    if (!material || !quantidade || quantidade <= 0) {
        return res.status(400).json({erro: 'Dados inválidos.'})
    }
    try {
        const resultado = await db.query("UPDATE materia_prima SET quantidade = quantidade + $1 WHERE nome ILIKE $2", [quantidade, material + '%'] )
        if (resultado.rowCount === 0) {
            return res.status(404).json({erro: 'Material não encontrado.'})
        }
        res.json({mensagem: `${quantidade} Kg adicionados a ${material}!`})
    } catch (err) {
        console.error('Erro ao repor: ', err)
        res.status(500).json({erro: 'Erro ao repor.'})
    }
})

// Financeiro: Aprovar Pagamento

app.post('/api/financeiro/aprovar', verificarAutenticacao(['Gerente','Financeiro']), async (req, res) => {
    const {codigo_pedido} = req.body
    if (!codigo_pedido) {
        return res.status(400).json({erro: 'Informe o código do pedido.'})
    }
    try {
        const pedResult = await db.query("SELECT * FROM encomendas WHERE codigo_pedido = $1 AND status = 'PENDENTE'", [codigo_pedido])
        const pedido = pedResult.rows[0]
        if (!pedido) return res.status(404).json({erro: 'Pedido não encontrado ou já aprovado'})
        await db.query("UPDATE encomendas SET status = 'APROVADO' WHERE id=$1", [pedido.id])
        await db.query("UPDATE estoque_blocos SET quantidade = quantidade - $1 WHERE tipo = $2", [pedido.quantidade, pedido.tipo_bloco])
        res.json({mensagem: `Pagamento confirmado! Pedido ${codigo_pedido} liberado para entrega.`})
    } catch (err) {
        console.error('Erro ao aprovar. ', err)
        res.status(500).json({erro: 'Erro ao aprovar.'})
    }
})

// Frotas: Despachar camião

app.post('/api/frotas/despachar', verificarAutenticacao(['Gerente', 'Logistica']), async (req, res) => {
    const {codigo_pedido, camiao_id} = req.body
    try {
        const pedResult = await db.query(`SELECT * FROM encomendas WHERE codigo_pedido = $1 AND status = 'APROVADO'`, [codigo_pedido])
        if(pedResult.rows.length === 0) return res.status(400).json({erro: 'Pedido inválido | não aprovado pelo financeiro | já entregue ou está em entraga'})
        const camResult = await db.query(`SELECT * FROM frotas WHERE id = $1 AND status = 'DISPONIVEL'`, [camiao_id])
        if (camResult.rows.length === 0) return res.status(400).json({erro: 'Camião indisponivel ou inexistente'})
        await db.query(`UPDATE encomendas SET status = 'EM_ENTREGA' WHERE id = $1`, [pedResult.rows[0].id])
        await db.query(`UPDATE frotas SET status = 'EM_ROTA' WHERE id = $1`, [camiao_id])
        res.json({mensagem: `Camião ${camResult.rows[0].matricula} despachado!`})
    } catch (err) {
        console.error(err)
        res.status(500).json({erro: 'Erro ao despachar.'})
    }

})

// Frotas: Concluir Entrega

app.post('/api/frotas/concluir', verificarAutenticacao(['Gerente', 'Logistica']), async (req, res) => {
    const {codigo_pedido, camiao_id} = req.body
    try {
        pedResult = await db.query(`SELECT * FROM encomendas WHERE codigo_pedido = $1 AND status = 'EM_ENTREGA'`, [codigo_pedido])
        if (pedResult.rows.length === 0) return res.status(400).json({erro: 'Pedido não encontrado'})
        camResult = await db.query("SELECT * FROM frotas WHERE id = $1", [camiao_id])
        if (camResult.rows.length === 0) return res.status(400).json({erro: 'Camião não encontrado'})
        await db.query("UPDATE encomendas SET status = 'ENTREGUE' WHERE id = $1", [pedResult.rows[0].id])
        await db.query("UPDATE frotas SET status = 'DISPONIVEL' WHERE id = $1", [camiao_id])
        res.json({mensagem: `Entrega ${pedResult.rows[0].codigo_pedido} concluída e camião ${camResult.rows[0].id} disponível!`})
    } catch (err) {
        console.error(err)
        res.status(500).json({erro: 'Erro ao concluir.'})
    }
})

// RH: Cadastrar Trabalhador (Apenas Gerente)

app.post('/api/trabalhadores', verificarAutenticacao(['Gerente']), async (req, res) => {
    const {nome, cargo, senha} = req.body
    if (!nome || !cargo || !senha) return res.status(400).json({erro: 'Preencha todos os campos'})
    try {
        const senha_hash = await bcrypt.hash(senha, 10)
        await db.query(`INSERT INTO trabalhadores (nome, cargo, senha_hash) VALUES ($1, $2, $3)`, [nome, cargo, senha_hash])
        res.status(201).json({mensagem: 'Trabalhador Registado!'})
    } catch (error) {
        if (error.code === '23505') return res.status(400).json({erro: 'Utilizador já existe'})
        console.error(error)
        res.status(500).json({erro: 'Erro ao registar.'})
    }
})

const PORT = process.env.PORT || 3000
app.listen(PORT, () => {
    console.log(`Servidor a correr na porta ${PORT}`)
})
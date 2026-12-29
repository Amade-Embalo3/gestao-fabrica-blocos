// Carteiro Central

async function enviarParaApi(rota, dados) {
    const resposta = await fetch(rota,{
        method: 'POST',
        headers: {'Content-type': 'application/json'},
        body: 'JSON.stringify(dados)'
    })

    const resultado = resposta.json()
    alert(resultado.mensagem || resultado.erro)
    return resultado.ok
}

async function name(params) {
    
}
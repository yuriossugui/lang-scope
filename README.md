# API de Consulta Inteligente a Documentos (RAG + LangChain + LangGraph)

API REST em **Python + FastAPI** que permite importar documentos e realizar perguntas em linguagem natural sobre o conteúdo deles, utilizando uma arquitetura **RAG (Retrieval-Augmented Generation)** com **LangChain**, **LangGraph** e o modelo **Google Gemini**. O projeto inclui um frontend web com painel de extrato (KPIs e gráficos), importação, consulta e visualização das fontes.

## Sumário

- [Objetivo](#objetivo)
- [Arquitetura da solução](#arquitetura-da-solução)
- [Tecnologias utilizadas](#tecnologias-utilizadas)
- [Decisões técnicas](#decisões-técnicas)
- [Estrutura de diretórios](#estrutura-de-diretórios)
- [Pré-requisitos](#pré-requisitos)
- [Configuração das variáveis de ambiente](#configuração-das-variáveis-de-ambiente)
- [Instalação das dependências](#instalação-das-dependências)
- [Como executar o backend Python](#como-executar-o-backend-python)
- [Como executar o serviço de embeddings (JavaScript)](#como-executar-o-serviço-de-embeddings-javascript)
- [Como executar o frontend](#como-executar-o-frontend)
- [Execução com Docker Compose](#execução-com-docker-compose)
- [Exemplos de requisições e respostas](#exemplos-de-requisições-e-respostas)
- [Como executar os testes](#como-executar-os-testes)
- [Persistência e gerenciamento](#persistência-e-gerenciamento)

## Objetivo

Permitir importar arquivos (`.ofx`, `.pdf`, `.csv`) e, a partir deles, responder perguntas em linguagem natural com base exclusivamente no conteúdo importado, citando as fontes (documento, página/linha/registro) quando disponíveis, além de exibir um painel com KPIs e gráficos calculados diretamente dos lançamentos do extrato.

## Arquitetura da solução

A solução separa responsabilidades em camadas (Clean Architecture simplificado):

1. **Frontend (React + Vite)** — interface web com duas visões: **Painel do extrato** (KPIs, fita diária, fluxo de entradas/saídas, maiores despesas e tabela de lançamentos) e **Consulta e importação** (upload, seleção de escopo, perguntas em linguagem natural e fontes).
2. **API (FastAPI)** — rotas REST, validação de entrada/saída com Pydantic, tratamento centralizado de exceções.
3. **Serviço de documentos** — orquestração da importação: validação de arquivo, extração de conteúdo, geração de embeddings, persistência no vector store e registro de metadados.
4. **Extratores de documento** — um extrator por formato (PDF, CSV, OFX), facilmente extensível para novos formatos.
5. **Serviço de embeddings (Node.js + Transformers.js)** — microserviço HTTP independente que gera vetores localmente com o modelo `Xenova/all-MiniLM-L6-v2` do Hugging Face.
6. **Vector Store (ChromaDB)** — armazena vetores, textos e metadados; permite busca por similaridade, filtragem por documento e exclusão completa de vetores de um documento (sem dados órfãos).
7. **LangChain** — adaptador `Embeddings` que consome os vetores gerados pelo serviço Node.js; integração com o LLM via `ChatGoogleGenerativeAI`.
8. **LangGraph** — orquestra o fluxo de consulta: **recuperação de contexto → geração da resposta**.
9. **Normalização da resposta da LLM** — converte o conteúdo retornado pelo Gemini/LangChain (string ou blocos de conteúdo estruturados) em texto legível para humanos antes de enviar à API/frontend.

```
Navegador
  │ HTTP
  ▼
+---------------------+      proxy /documents,/chat,/health      +-----------------------------+
|     Frontend        | ───────────────────────────────────────► |   Backend Python (FastAPI)  |
|  React + Vite/Nginx |                                          |  - Rotas / Pydantic         |
+---------------------+                                          |  - Serviço docs             |
                                                                 |  - Vector Store (ChromaDB)  |
                                                                 |  - LangChain / LangGraph    |
                                                                 |  - LLM (Gemini)             |
                                                                 +-------------┬---------------+
                                                                               │ HTTP /embed
                                                                               ▼
                                                                 +-----------------------------+
                                                                 | Embeddings Service (Node)   |
                                                                 |  - Transformers.js          |
                                                                 |  - all-MiniLM-L6-v2         |
                                                                 +-----------------------------+
```

## Tecnologias utilizadas

| Camada | Tecnologia |
|--------|------------|
| Linguagem backend | Python 3 |
| API REST | FastAPI |
| Validação | Pydantic |
| Processamento de documentos | LangChain, pypdf, ofxparse, csv (stdlib) |
| Orquestração do agente | LangGraph |
| LLM | Google Gemini (`ChatGoogleGenerativeAI`) |
| Embeddings | Transformers.js (`@xenova/transformers`, `Xenova/all-MiniLM-L6-v2`) via serviço Node.js/Express |
| Vector Store | ChromaDB (persistência local) |
| HTTP client | httpx |
| Frontend | React 18, Vite, CSS |
| Testes | pytest, pytest-asyncio |
| Containerização | Docker, Docker Compose, Nginx |

## Decisões técnicas

### Integração com Transformers.js (obrigatório ser JavaScript)
Transformers.js é uma biblioteca do ecossistema Node.js. Para usá-la sem substituí-la por embeddings em Python, foi criado um **microserviço Node.js/Express independente** (`embeddings-service/`) que expõe `POST /embed`. O backend Python consome esse serviço por HTTP. O LangChain consome os embeddings por meio de uma classe customizada `TransformersJsEmbeddings` (subclasse de `langchain_core.embeddings.Embeddings`) que faz chamadas síncronas HTTP ao microserviço.

### Modelo de embeddings
`Xenova/all-MiniLM-L6-v2` (384 dimensões): modelo gratuito, open source, leve, rápido e com boa qualidade para busca semântica em português/inglês. Executado localmente, sem custo e sem chave de API.

### Vector Store
ChromaDB: persistência em disco, suporte a metadados, filtragem por `document_id` (essencial para consulta restrita e exclusão sem dados órfãos) e API Python simples. Não requer servidor externo separado.

### LLM
`ChatGoogleGenerativeAI` do `langchain_google_genai`, conforme exigido pelo PRD. A chave `GOOGLE_API_KEY` é lida de variável de ambiente e nunca exposta nas respostas.

### Normalização da resposta da LLM
Modelos Gemini mais recentes (via LangChain) podem retornar `AIMessage.content` como uma lista de blocos estruturados (ex.: `[{'type': 'text', 'text': '...', 'extras': {...}}]`) em vez de uma string simples. Para evitar que a API exponha `repr`/metadados (assinatura, `response_metadata`, uso de tokens) ao cliente, o backend extrai apenas o texto humano em `app/services/llm_response.py` antes de retornar a resposta. O frontend também possui uma camada de formatação (`frontend/src/formatResponse.js`) que organiza o texto em parágrafos, rótulos de seção e listas, converte rótulos de lançamentos (`DEBIT`/`CREDIT` → `DÉBITO`/`CRÉDITO`) e formata valores monetários de extratos bancários para o padrão brasileiro (`-640.00 DEBIT` → `R$ 640,00 DÉBITO`), aplicando a mesma formatação às respostas e aos trechos exibidos como fontes.

### Painel do extrato (dados determinísticos)
Os KPIs e gráficos do painel não dependem do LLM: o endpoint `GET /documents/{document_id}/transactions` lê todos os trechos armazenados no ChromaDB para o documento (`VectorStore.get_document_chunks`) e os converte em lançamentos estruturados (`app/services/statement_parser.py`: data, descrição, valor absoluto, tipo `DÉBITO`/`CRÉDITO` e valor com sinal). O frontend agrega esses lançamentos em `dashboardData.js` para calcular entradas, saídas, saldo do período, fluxo diário e maiores saídas. Isso evita os limites de recuperação do RAG (top 5 trechos) e garante números reproduzíveis. Todos os valores são exibidos no padrão brasileiro (`R$ 640,00 DÉBITO`).

### Evitar duplicação
Antes de importar, é calculado o SHA-256 do conteúdo do arquivo. Se um documento com o mesmo hash já estiver registrado, a importação é rejeitada com `409`.

### Exclusão sem dados órfãos
Ao excluir um documento, todos os seus chunks/vetores são removidos do ChromaDB (filtro por `document_id`), o arquivo armazenado é apagado e o registro é removido do catálogo.

## Estrutura de diretórios

```text
lang-scope/
├── README.md
├── .gitignore
├── docker-compose.yml
├── backend/
│   ├── .env.example
│   ├── requirements.txt
│   ├── Dockerfile
│   ├── app/
│   │   ├── __init__.py
│   │   ├── main.py                 # FastAPI app + exception handler
│   │   ├── config.py               # Settings (pydantic-settings, .env)
│   │   ├── core/
│   │   │   ├── exceptions.py       # Exceções centralizadas
│   │   │   └── logging.py
│   │   ├── api/
│   │   │   ├── deps.py
│   │   │   └── v1/
│   │   │       └── endpoints/
│   │   │           ├── documents.py  # POST /upload, GET /, GET /{id}, GET /{id}/transactions, DELETE /{id}
│   │   │           └── chat.py       # POST /ask
│   │   ├── models/
│   │   │   └── document.py         # DocumentChunk, DocumentInfo
│   │   ├── schemas/
│   │   │   ├── document.py         # Pydantic schemas de documentos
│   │   │   ├── transaction.py      # Pydantic schemas de lançamentos
│   │   │   └── chat.py             # Pydantic schemas de chat
│   │   └── services/
│   │       ├── __init__.py
│   │       ├── document_service.py # Orquestração import/list/get/transactions/delete
│   │       ├── embeddings_service.py # Cliente HTTP do serviço Node.js
│   │       ├── langchain_embeddings.py # Adaptador LangChain Embeddings
│   │       ├── vector_store.py     # ChromaDB wrapper
│   │       ├── statement_parser.py # Parser determinístico de lançamentos
│   │       ├── llm.py              # ChatGoogleGenerativeAI wrapper
│   │       ├── llm_response.py     # Normalização do conteúdo da resposta da LLM
│   │       ├── langgraph_flow.py   # Grafo RAG (retrieve → generate)
│   │       └── extraction/
│   │           ├── base.py
│   │           ├── pdf.py          # pypdf
│   │           ├── csv.py          # csv (stdlib)
│   │           └── ofx.py          # ofxparse + fallback regex
│   └── tests/
│       ├── conftest.py
│       ├── test_extraction.py
│       ├── test_embeddings_service.py
│       ├── test_vector_store.py
│       ├── test_langgraph_flow.py
│       ├── test_document_upload.py
│       ├── test_chat.py
│       ├── test_llm_response.py
│       └── test_statement_parser.py
├── embeddings-service/
│   ├── package.json
│   ├── package-lock.json
│   ├── Dockerfile
│   └── src/
│       ├── index.js            # Express app
│       └── embeddings.js       # pipeline Transformers.js + /embed
└── frontend/
    ├── package.json
    ├── vite.config.js          # proxy /documents,/chat,/health -> backend
    ├── Dockerfile              # build Vite + serve Nginx
    ├── nginx.conf              # SPA + proxy para backend
    ├── index.html
    ├── public/
    │   └── favicon.svg
    └── src/
        ├── main.jsx
        ├── App.jsx             # abas "Painel do extrato" e "Consulta e importação"
        ├── Dashboard.jsx       # KPIs, "Fita do extrato", gráficos e tabela
        ├── dashboard.css       # estilos do painel
        ├── dashboardData.js    # agregação dos lançamentos
        ├── api.js
        ├── formatResponse.js   # normalização, formatação de texto e valores bancários
        ├── styles.css
        └── workspace.css
```

## Pré-requisitos

- Python 3.10+ (testado com Python 3.14)
- Node.js 18+ e npm
- Chave de API do Google Gemini (https://aistudio.google.com/app/apikey)
- (Opcional) Docker e Docker Compose

## Configuração das variáveis de ambiente

Copie o arquivo de exemplo e preencha os valores:

```bash
cp backend/.env.example backend/.env
```

Edite `backend/.env`, preenchendo ao menos:

```env
GOOGLE_API_KEY=sua-chave-do-google-aqui
```

Variáveis disponíveis:

| Variável | Padrão | Descrição |
|----------|--------|-----------|
| `APP_NAME` | `Intelligent Document Query API` | Nome da aplicação |
| `APP_VERSION` | `1.0.0` | Versão da aplicação |
| `DEBUG` | `false` | Modo depuração |
| `GOOGLE_API_KEY` | (obrigatório) | Chave da API Google Gemini |
| `GEMINI_MODEL` | `gemini-3.1-flash-lite` | Modelo do Gemini |
| `EMBEDDINGS_SERVICE_URL` | `http://localhost:8001` | URL do serviço de embeddings Node.js |
| `EMBEDDINGS_MODEL` | `Xenova/all-MiniLM-L6-v2` | Modelo Transformers.js |
| `EMBEDDING_DIMENSION` | `384` | Dimensão dos vetores |
| `VECTOR_STORE_DIR` | `./data/vector_store` | Pasta de persistência ChromaDB |
| `COLLECTION_NAME` | `documents` | Nome da coleção |
| `UPLOAD_DIR` | `./data/uploads` | Pasta de arquivos enviados |
| `MAX_FILE_SIZE_MB` | `10` | Tamanho máximo do arquivo |

> **Docker Compose:** o `docker-compose.yml` lê as variáveis em `./backend/.env` (`env_file`) e sobrescreve `EMBEDDINGS_SERVICE_URL` para `http://embeddings:8001` (nome do serviço na rede interna do Compose). Para execução local fora do Docker, mantenha `http://localhost:8001`.

## Instalação das dependências

Backend Python:

```bash
cd backend
pip install -r requirements.txt
```

Serviço de embeddings (Node.js):

```bash
cd embeddings-service
npm install
```

Frontend (opcional, para rodar fora do Docker):

```bash
cd frontend
npm install
```

## Como executar o backend Python

```bash
cd backend
# garanta que o .env esteja configurado
uvicorn app.main:app --reload --port 8000
```

A API fica disponível em `http://localhost:8000` e a documentação interativa em `http://localhost:8000/docs`.

## Como executar o serviço de embeddings (JavaScript)

O backend depende deste serviço para gerar embeddings. Ele deve estar rodando antes de importar documentos.

```bash
cd embeddings-service
npm start   # ou: node src/index.js
```

O serviço fica disponível em `http://localhost:8001` (`GET /health` e `POST /embed`).

Na primeira execução, o Transformers.js baixa o modelo `Xenova/all-MiniLM-L6-v2` (pode demorar alguns segundos). O `embeddings-service/Dockerfile` usa `node:20-slim` (glibc) porque o `onnxruntime-node` requer `ld-linux-x86-64.so.2`, ausente em imagens Alpine.

## Como executar o frontend

Em desenvolvimento (com proxy para o backend):

```bash
cd frontend
npm run dev
```

O frontend fica disponível em `http://localhost:5173`. O `vite.config.js` faz proxy de `/documents`, `/chat` e `/health` para `http://localhost:8000`, evitando CORS sem alterar o backend.

Para apontar para outra URL da API, defina `VITE_API_BASE_URL` em `frontend/.env`:

```env
VITE_API_BASE_URL=http://localhost:8000
```

## Execução com Docker Compose

Sobe frontend, backend e serviço de embeddings:

```bash
docker compose up --build
```

Serviços:

| Serviço | URL | Observação |
|---------|-----|------------|
| Frontend | `http://localhost:5173` | Nginx servindo build do Vite + proxy para o backend |
| Backend | `http://localhost:8000` | FastAPI (`/docs` para Swagger) |
| Embeddings | `http://localhost:8001` | Transformers.js (`/health`, `/embed`) |

Não esqueça de criar o `backend/.env` com a `GOOGLE_API_KEY` antes de subir.

## Exemplos de requisições e respostas

### 1. Importar documento

```http
POST /documents/upload
Content-Type: multipart/form-data

file: <arquivo.extrato.csv>
```

Resposta (201):

```json
{
  "document_id": "doc_6bff5c870923cedc",
  "original_filename": "extrato.csv",
  "file_format": "csv",
  "imported_at": "2026-11-19T13:06:03.327591Z",
  "chunk_count": 2,
  "message": "Document imported successfully"
}
```

Arquivo com extensão não suportada → `400`. Conteúdo duplicado (mesmo hash) → `409`.

### 2. Listar documentos

```http
GET /documents
```

Resposta (200):

```json
[
  {
    "document_id": "doc_6bff5c870923cedc",
    "original_filename": "extrato.csv",
    "file_format": "csv",
    "imported_at": "2026-11-19T13:06:03.327591Z",
    "chunk_count": 2
  }
]
```

### 3. Consultar um documento

```http
GET /documents/doc_6bff5c870923cedc
```

### 4. Consultar lançamentos do extrato (painel)

```http
GET /documents/doc_6bff5c870923cedc/transactions
```

Resposta (200):

```json
{
  "document_id": "doc_6bff5c870923cedc",
  "original_filename": "extrato.csv",
  "file_format": "csv",
  "imported_at": "2026-11-19T13:06:03.327591Z",
  "chunk_count": 2,
  "metadata": {},
  "transactions": [
    {
      "transaction_id": "linha-1",
      "date": "2024-01-12",
      "description": "Transferencia recebida",
      "amount": 2000.0,
      "type": "CRÉDITO",
      "signed_amount": 2000.0,
      "reference": "2024-01-12",
      "chunk_id": "c1"
    },
    {
      "transaction_id": "linha-2",
      "date": "2024-01-13",
      "description": "Mercado",
      "amount": 15.9,
      "type": "DÉBITO",
      "signed_amount": -15.9,
      "reference": "2024-01-13",
      "chunk_id": "c2"
    }
  ]
}
```

### 5. Excluir documento e seus embeddings

```http
DELETE /documents/doc_6bff5c870923cedc
```

Resposta (200):

```json
{
  "document_id": "doc_6bff5c870923cedc",
  "deleted_chunks": 2,
  "message": "Document and its embeddings deleted successfully"
}
```

### 6. Fazer uma pergunta (RAG via LangGraph)

```http
POST /chat/ask
Content-Type: application/json

{
  "question": "Qual o saldo da conta?",
  "document_ids": ["doc_6bff5c870923cedc"]
}
```

Resposta (200):

```json
{
  "answer": "O saldo é 1000 reais, conforme o extrato.",
  "sources": [
    {
      "document_id": "doc_6bff5c870923cedc",
      "document_name": "extrato.csv",
      "chunk_id": "c1",
      "content": "2024-01-12 | Transferencia recebida | 2000.00",
      "reference": "linha 3"
    }
  ],
  "documents_consulted": ["doc_6bff5c870923cedc"]
}
```

Quando não há dados suficientes, a resposta informa que não é possível responder com base nos documentos importados. O campo `answer` contém apenas texto legível (sem metadados internos do modelo).

## Como executar os testes

```bash
cd backend
pip install -r requirements.txt   # inclui pytest e pytest-asyncio
python -m pytest tests/ -v
```

Os testes usam **mocks** para serviços externos (embeddings Node.js, ChromaDB e LLM Google), não exigindo chamadas reais à API do Google nem ao serviço de embeddings durante a suíte automatizada.

## Persistência e gerenciamento

- Os documentos importados são registrados em `data/vector_store/documents_registry.json` e os arquivos originais ficam em `data/uploads/`.
- Os vetores e metadados são persistidos pelo ChromaDB em `data/vector_store/`.
- `GET /documents` lista todos os documentos com metadados.
- `GET /documents/{id}` consulta um documento individualmente.
- `GET /documents/{id}/transactions` retorna os lançamentos estruturados do extrato para o painel.
- `DELETE /documents/{id}` remove o documento, seu arquivo e **todos** os vetores associados (sem dados órfãos).
- A deduplicação por hash SHA-256 evita reprocessamento de conteúdos já importados.

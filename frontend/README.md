# LangScope — Frontend

Interface web para o **Intelligent Document Query API**: importação de documentos (`.pdf`, `.csv`, `.ofx`) e consultas em linguagem natural com exibição das fontes consultadas.

## Requisitos

- Node.js 18+
- Backend Python rodando em `http://localhost:8000` (com o serviço de embeddings em `http://localhost:8001`)

## Como executar

```bash
cd frontend
npm install
npm run dev
```

A aplicação fica disponível em `http://localhost:5173`.

O `vite.config.js` faz proxy de `/documents`, `/chat` e `/health` para `http://localhost:8000`, evitando problemas de CORS sem alterar o backend.

### Via Docker Compose (recomendado)

A partir da raiz do repositório:

```bash
docker compose up --build
```

O serviço `frontend` compila os arquivos estáticos em uma imagem `node` e os serve com `nginx`, que também faz proxy das chamadas de API para `http://backend:8000`. A aplicação fica disponível em `http://localhost:5173`.

Para apontar para outra URL da API (ex.: container Docker), defina `VITE_API_BASE_URL` em um arquivo `frontend/.env`:

```
VITE_API_BASE_URL=http://localhost:8000
```

## Build

```bash
npm run build
npm run preview
```

## Funcionalidades (contrato OpenAPI)

| Ação | Endpoint |
|------|----------|
| Verificar status da API | `GET /health` |
| Listar documentos importados | `GET /documents/` |
| Importar documento | `POST /documents/upload` |
| Excluir documento e embeddings | `DELETE /documents/{document_id}` |
| Fazer pergunta (RAG) | `POST /chat/ask` |

A seleção de documentos na lista restringe o escopo da consulta via `document_ids`; sem seleção, a busca considera todos os documentos importados.

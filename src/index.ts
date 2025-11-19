import { readFileSync } from 'node:fs'
import * as process from 'node:process';

import express, { type Request, type Response, type NextFunction } from 'express';
import { FrontendApi, IdentityApi, Configuration } from '@ory/client-fetch';

const app = express();
const PORT = process.env['PORT'] || 3000;
const uiBaseUrl = process.env['UI_BASE_URL'] || `http://localhost:${PORT}`;
const oryBaseUrl = process.env['ORY_BASE_URL'] || 'http://localhost:4000/';

const oryManagementApiUrl = process.env['ORY_MANAGEMENT_API_URL'] || 'http://localhost:4001/';

console.log('Ory Config:', { oryBaseUrl, oryManagementApiUrl });

// Eagerly load the HTML file at server startup
const LOGIN_PAGE_BYTES = readFileSync('./src/login.html').toString('utf-8').replace('<{{ORY_BASE_URL}}>', oryBaseUrl);

const ory = new FrontendApi(
  new Configuration({
    basePath: oryBaseUrl,
  }),
)

const identityApi = new IdentityApi(
  new Configuration({
    basePath: oryManagementApiUrl,
  }),
)

// Create alice user if it doesn't exist
async function ensureAliceUser() {
  try {
    const identities = await identityApi.listIdentities({ credentialsIdentifier: 'alice' });
    if (identities.length === 0) {
      console.log('Creating alice user...');
      await identityApi.createIdentity({
        createIdentityBody: {
          schema_id: 'default',
          traits: {
            username: 'alice'
          },
          credentials: {
            password: {
              config: {
                password: 'wonderland'
              }
            }
          }
        }
      });
      console.log('Alice user created successfully');
    } else {
      console.log('Alice user already exists');
    }
  } catch (error) {
    console.error('Error ensuring alice user:', error);
  }
}

const requireAuthMiddleware = async (req: Request, res: Response, next: NextFunction) => {
  try {
    const session = await ory.toSession({ cookie: req.header("cookie") })
    req.session = session
    next()
  } catch (error) {
    res.redirect(uiBaseUrl + "/login.html")
  }
}

const crossOriginMiddleware = async (_req: Request, res: Response, next: NextFunction) => {
  res.header('Access-Control-Allow-Origin', oryBaseUrl);
  res.header('Access-Control-Allow-Credentials', 'true');
  res.header('Access-Control-Allow-Headers', 'Content-Type, Cookie');
  next();
};

app.use(crossOriginMiddleware);

app.get("/", requireAuthMiddleware, (req, res) => {
  res.json(req.session)
})

app.get('/login.html', (_req: Request, res: Response) => {
  res.type('html').send(LOGIN_PAGE_BYTES);
});

app.get('/error', async (req: Request, res: Response) => {
  const errorId = req.query['id'] as string;
  if (!errorId) {
    res.status(400).send('<h1>Error</h1><p>Missing error ID</p>');
    return;
  }
  const infoUrl = `${oryBaseUrl}/self-service/errors?id=${errorId}`;
  try {
    const errInfo = await fetch(infoUrl);
    type oryError = { error: { message: string, reason: string } }
    const errObj = await errInfo.json() as oryError;
    const { message, reason } = errObj.error;
    res.status(400).send(`<h1>Error</h1><p>${message}</p><br/><pre>${reason}</pre>`);
  }  catch (error) {
    res.status(400).send(`<h1>Unexpected Error</h1><p>There was an error fetching the error details:</p><br /><pre>${error}</pre>`);
  }
});

// Start server
app.listen(PORT, async () => {
    await ensureAliceUser();
  console.log(`Server is running at http://localhost:${PORT}`);
});

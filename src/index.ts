import { readFileSync } from 'node:fs'
import * as process from 'node:process';

import express, { type Request, type Response, type NextFunction } from 'express';
import { FrontendApi, Configuration } from '@ory/client-fetch';

import { createUser } from './createUser';

const app = express();
const PORT = process.env['PORT'] || 3000;
const uiBaseUrl = process.env['UI_BASE_URL'] || `http://localhost:${PORT}`;
const oryPrivateBaseUrl = process.env['ORY_PRIVATE_BASE_URL'] || 'http://ory-kratos:4433/';
const oryPublicBaseUrl = process.env['ORY_WEB_BASE_URL'] || 'http://localhost:4000/';
const skipUserCreation = process.env['SKIP_USER_CREATION']?.toLowerCase() === 'true';

// Eagerly load the HTML file at server startup and perform replacements
const LOGIN_PAGE_BYTES = ((fileName: string): string => {
  const replacements = new Map<string, string>([
    ['<{{ORY_BASE_URL}}>', oryPublicBaseUrl],
    ['<{{SKIPPED_USER}}>', skipUserCreation ? 'true' : 'false'],
  ]);
  let contentStr = readFileSync(fileName).toString('utf-8');
  for (const [key, value] of replacements) {
    contentStr = contentStr.replace(key, value);
  }
  return contentStr;
})('./src/login.html');

const ory = new FrontendApi(
  new Configuration({
    basePath: oryPrivateBaseUrl,
  }),
)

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
  res.header('Access-Control-Allow-Origin', oryPublicBaseUrl);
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
  const infoUrl = `${oryPrivateBaseUrl}/self-service/errors?id=${errorId}`;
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
  if (!skipUserCreation) {
    await createUser({ username: 'alice', password: 'wonderland' }, false);
  }
  console.log(`Server is running at http://localhost:${PORT}`);
});

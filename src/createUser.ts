import { Configuration, type Identity, IdentityApi } from "@ory/client-fetch";

const oryManagementApiUrl = process.env['ORY_MANAGEMENT_API_URL'] || 'http://localhost:4001/';

const identityApi = new IdentityApi(
  new Configuration({
    basePath: oryManagementApiUrl,
  }),
)

export type UserCredential = {
  username: string;
  password: string;
};

export async function createUser({ username, password }: UserCredential, failIfExists: boolean = false): Promise<Identity> {
  if (!username) {
    throw new Error('Username must be provided');
  }
  if (!password) {
    throw new Error('Password must be provided');
  }
  const identities = await identityApi.listIdentities({ credentialsIdentifier: username });
  if (identities.length === 0) {
    console.log(`Creating user: "${username}"...`);
    try {
      const result = await identityApi.createIdentity({
        createIdentityBody: {
          schema_id: 'default',
          traits: {
            username,
          },
          credentials: {
            password: {
              config: {
                password,
              }
            }
          }
        }
      });
      console.info(`User ${username} created successfully`);
      return result;
    } catch (error) {
      console.error(`Error creating user: "${username}"`, error);
      throw error;
    }
  } else {
    if (failIfExists) {
      throw new Error(`User already exists: "${username}"`);
    }
    console.info(`User ${username} already exists`);
    const existingIdentity = identities[0] as Identity;
    return existingIdentity;
  }
}

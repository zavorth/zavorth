/**
 * @deprecated Legacy root path kept for strangler compatibility until M13.
 */
export type { AuthProvider, ResolvedCredentials } from '../../domain/providers/infrastructure/auth/index.js';
export { ApiKeyAuth, OAuthAuth, DeviceCodeAuth, AwsSdkAuth, VertexAuth, registerAuth, getAuth } from '../../domain/providers/infrastructure/auth/index.js';

/**
 * The sandbox surface of a provider plugin manifest.
 *
 * A provider plugin declares, in its manifest, the sandbox profile it asks to
 * run under and the capabilities it needs. Both come from the vocabulary the
 * platform already owns for every package, so a provider plugin reads like any
 * other package and the platform has a single place where the declaration is
 * validated.
 *
 * The schema is the boundary check: a manifest that carries an unknown
 * profile or an unknown permission is refused instead of being silently
 * narrowed.
 */

import { z } from 'zod';
import {
  ZAVORTH_PACKAGE_PERMISSION_KINDS,
  ZAVORTH_PACKAGE_PERMISSION_SCOPES,
  ZAVORTH_PACKAGE_SANDBOX_PROFILES,
} from '../../../ecosystem/application/contracts/ZavorthPackageManifest.js';

export const providerPluginSandboxProfileSchema = z.enum(ZAVORTH_PACKAGE_SANDBOX_PROFILES);

export const providerPluginPermissionSchema = z.object({
  kind: z.enum(ZAVORTH_PACKAGE_PERMISSION_KINDS),
  scope: z.enum(ZAVORTH_PACKAGE_PERMISSION_SCOPES),
  /** Why the plugin needs the capability. Shown to the reviewer. */
  reason: z.string().trim().min(1),
  required: z.boolean(),
});

export const providerPluginSandboxSchema = z.object({
  sandboxProfile: providerPluginSandboxProfileSchema,
  permissions: z.array(providerPluginPermissionSchema),
});

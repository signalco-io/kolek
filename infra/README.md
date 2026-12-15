# Production infrastructure

This standalone Pulumi project owns one West Europe resource group. Keep Pulumi dependencies out of the web build. The Vercel project already exists. Its Git integration, production alias and preview protection remain independent of Azure.

## Validate offline

```sh
pnpm -C infra install --frozen-lockfile
pnpm -C infra test
```

The test registers the actual program with Pulumi mocks. It checks access scopes, account settings, backup policy, partitioning and federation. It does not create resources.

## Provision

Use Node.js 26, pnpm 11.29.0, Azure CLI, Pulumi CLI 3.279.0 and an Azure identity authorized to deploy the selected subscription and assign Blob access at container scope. The data plane does not require account keys. Authenticate interactively or via a deployment identity. Never put tokens or passphrases in the checkout.

Select an access-controlled [Pulumi state backend](https://www.pulumi.com/docs/iac/operations/stack-management/using-a-diy-backend/) separate from the application data. For Azure Blob state, set `AZURE_STORAGE_ACCOUNT` to the state account, use a private state container and provide an Azure Key Vault encryption key URI as `PULUMI_SECRETS_PROVIDER`. Grant the operator access to those resources. Do not grant the web runtime access to state.

```sh
cd infra
az account show --subscription "$AZURE_SUBSCRIPTION_ID" --query '{name:name,state:state}'
export AZURE_TOKEN_CREDENTIALS=AzureCLICredential
export PULUMI_BACKEND_URL="azblob://${STATE_CONTAINER}"
pulumi stack init production --secrets-provider "$PULUMI_SECRETS_PROVIDER"
pulumi config set --stack production azure-native:subscriptionId "$AZURE_SUBSCRIPTION_ID"
pulumi config set --stack production azure-native:tenantId "$AZURE_TENANT_ID"
pnpm build
pulumi preview --stack production --diff --save-plan production.plan
pulumi up --stack production --plan production.plan
pulumi preview --stack production --refresh --expect-no-changes
```

For an existing stack select it instead of initializing it. Keep the stack settings, backend address and encryption provider in private deployment configuration. Review the plan before applying. The first run should only create the group, two accounts, database, containers, Blob service settings, identity, federation and two scoped role assignments. Stop on any unexpected replacement, deletion or expanded scope. The resources are protected. Keep plans and state private.

The defaults are for the existing Signalco team and Kolek project. For a fork, set `kolek:team`, `kolek:project` and `kolek:prefix` before provisioning. Set your own Vercel project variables from the seven allowlisted runtime outputs. Do not run the Signalco-specific helper for a fork.

## Connect the existing host

Use the Vercel CLI signed in to the Signalco team. The helper verifies the repository, main branch, team issuer and existing production alias. It reads noncredential Pulumi outputs and scopes changes to production. Run from the repository root.

```sh
node infra/configure-host.mjs https://kolek-seven.vercel.app
node infra/configure-host.mjs https://kolek-seven.vercel.app apply
```

Verify the variable names on the project before deploying. Registration is closed by default. Existing users can still sign in while registration is closed.

### Registration

For public sign-up, set `KOLEK_ENROLLMENT` to `enabled` in production and redeploy main. This is the Signalco configuration. Verify that a signed-out read returns HTTP 401 with `registration: "open"` and that **Create account** offers **Create passkey** without asking for a code. Remove the setting and redeploy to stop new registrations without disabling sign-in.

To keep outstanding invitations usable while opening registration, put `enabled,` before the existing entries. People with a prepared workspace can visit `/?access=invite` and enter their code there. Ordinary registration creates a separate empty workspace. Never put the code in the URL.

### Create a private workspace

Run `node infra/invite.mjs` locally in a private terminal. Set the **production** `KOLEK_ENROLLMENT` variable to the first value, which contains only an expiration timestamp and a hash. Separate multiple values with commas. Redeploy main. Never place the invitation code itself in a deployment setting, repository, URL or project note.

Use the second value in **Create account → Invitation code** and choose **Create passkey** within 24 hours. Save the passkey on the intended device. The server verifies the invitation again after passkey verification, then records a single claim in Cosmos DB. Generate a fresh invitation if registration fails after the claim. An invitation creates a separate personal workspace and never grants access to an existing one.

To revoke unused invitations, remove their values and redeploy. Omit `enabled` for invitation-only registration.

### Optional first import

Run `node infra/invite.mjs --preload` to create a fresh invitation with a separate temporary MCP token. Set the printed deployment setting and redeploy. Use the temporary token only with a trusted import client to populate the new workspace using [live MCP](../docs/mcp.md). Never reuse an invitation or issue a preload token for an existing account.

To end the import before registration, replace just the final hash in the three-part setting with `-` and redeploy. Preserve both periods and the first two fields so the passkey claims the correct workspace. The temporary token also stops working on claim or expiry. Register before the invitation expires. Keep the source data until you verify the cloud copy. The passkey owner can issue ongoing agent access separately.

## Readback and recovery

1. Inspect both Azure accounts, the workspace partition key, Blob public access and the exact production federated subject. Confirm only container-scoped data roles for the web identity.
2. Confirm an anonymous workspace read returns 401 on production, while preview returns 503. Check the Vercel deployment commit matches Git.
3. With a disposable workspace, register a passkey, create a fictional project, make a Blob backup, sign out, sign in and load it. Verify another passkey sees a separate empty workspace. The browser test exercises this flow against memory, not Azure.
4. To pause cloud access, remove the production `KOLEK_ORIGIN` setting and redeploy. Keep the accounts and state intact. Use a private download or the last saved Blob backup to recover data. Point-in-time recovery of Cosmos and Azure Blob undelete require an authorized operator and a separate recovery review.

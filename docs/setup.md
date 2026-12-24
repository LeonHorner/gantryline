# Set up the distribution

The distribution opens pull requests in other repositories. The token of a workflow cannot do that, so it uses a GitHub App. Until the app is set up, the workflow is skipped.

## 1. Create the app

Open [Settings > Developer settings > GitHub Apps > New GitHub App](https://github.com/settings/apps/new).

| Field | Value |
| --- | --- |
| GitHub App name | any free name, for example `gantryline` |
| Homepage URL | the address of this repository |
| Webhook > Active | off |
| Repository permissions > Contents | Read and write |
| Repository permissions > Pull requests | Read and write |
| Repository permissions > Workflows | Read and write |
| Where can this GitHub App be installed? | Only on this account |

After creating it, note the **Client ID** and generate a **private key**. The browser downloads the key as a file.

## 2. Store the credentials

In this repository, under Settings:

1. **Environments > New environment**: `distribution`. Limit "Deployment branches and tags" to the branch `main`.
2. In that environment, add the secret `GANTRYLINE_APP_PRIVATE_KEY` with the complete content of the key file.
3. **Secrets and variables > Actions > Variables**: add the repository variable `GANTRYLINE_APP_CLIENT_ID`.

Delete the downloaded key file afterwards. If the key is ever lost or exposed, generate a new one and delete the old one in the app's settings.

## 3. Install the app

Choose **Install App** in the app's settings and select the projects. A project without `.github/gantryline.yml` is never changed.

## How an update runs

- A stable release starts the distribution. It also runs once a day, which brings open pull requests up to date when a project's `main` has moved on, and it can be started by hand.
- Each project has at most one update pull request, on the branch `gantryline/update`. A newer version replaces its content.
- If someone else has committed to that branch, the distribution leaves it alone and the run fails with a note.
- The logs of a public repository are public, so private projects appear there only as "Private project 1".

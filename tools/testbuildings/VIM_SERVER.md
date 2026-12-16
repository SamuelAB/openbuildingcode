# Test buildings on the VIM server

Server: https://server-dev.vimaec.com, organisation "VIM Server Org".

## Workflow

1. **Build or edit the Revit project.** `build.py` builds a test building from its spec, and `versions.py` makes dated versions V1..V5. Both run in Revit 2027 through RevitBridge.
2. **Export a .vim** with the VIM 2027 exporter: native, with 3D (`revit_export_vim.py`, which `run.py` and `versions.py` call with `EXPORT3D=True` on Revit 2027).
3. **Upload it to a project** on the server. Each upload becomes the project's next version (v1, v2, ...), and the server keeps the older ones in history. A merge then builds the tables Power BI and the dashboards read.
4. **Reference or download any version later** by project (name or id) and version number.

## Commands

```
python tools/testbuildings/versions.py walkup                      # rebuild V1..V5 and export each to .vim
python tools/testbuildings/vim_server_upload.py walkup --dry-run   # show what would go up
python tools/testbuildings/vim_server_upload.py walkup             # upload V1..V5 oldest first, then merge
python tools/testbuildings/vim_server_upload.py list "Montreal Walk-up (test)"
python tools/testbuildings/vim_server_upload.py get  "Montreal Walk-up (test)" 3 walkup_v3.vim
```

The upload reuses an existing project with the same name, so new versions extend its history. `list` and `get` also accept a project id.

## Project names

Every new project name starts with `OpenBEP `, for example "OpenBEP Montreal Walk-up (test)". The script adds the prefix. The public API has no rename, so a project made before the prefix keeps its name, and the script still finds it under either name.

## What the server keeps

- It ignores the file name and file date sent with an upload. Every version takes the project's name, and its date is the upload time. Versions are told apart by vN, in upload order. Upload oldest first so that vN matches VN.
- A project fed only through the API, with no Revit sync source, shows status "Empty" after a successful merge.

## Token rules

- The personal access token lives in the **user** environment variable `VIM_SERVER_TOKEN`, or in `~/.vim-server-token`. Create it on the server's website.
- Never print it, log it, commit it or write it into any repo file.
- Send it only to the API host, server-dev.vimaec.com. File uploads and downloads go through signed storage URLs that need no token.
- **Never follow a redirect with the token.** Downloads answer with a 302 to Azure blob storage, and a client that follows redirects sends the bearer token there too. `vim_server_upload.py` reads the redirect and fetches the storage URL with no Authorization header.
- If a token leaks, revoke it on the website, create a new one and set it under the same name.

# Graph Report - sorna-vpn (1)  (2026-10-04)

## Corpus Check
- 102 files · ~127,394 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 5 file(s) not represented in the graph (top: .example 1, (none) 1, .lock 1)

## Summary
- 792 nodes · 2000 edges · 30 communities (25 shown, 5 thin omitted)
- Extraction: 99% EXTRACTED · 1% INFERRED · 0% AMBIGUOUS · INFERRED: 13 edges (avg confidence: 0.87)
- Token cost: 0 input · 0 output

## Community Hubs (Navigation)
- Infrastructure3D
- routingService
- provision
- main
- xray
- wireguardAndSshService
- managedDomainService
- xrayInboundService
- worldMapData
- package
- package
- apiService
- index
- desktopProvisioning
- initialState
- package
- index
- tsconfig
- INSTALLER-CONTRACT
- package
- test_http
- helpDocs
- package
- apiService
- package
- package
- TunnelTopology
- IMPLEMENTATION-STATUS
- run-ubuntu
- README

## God Nodes (most connected - your core abstractions)
1. `react` - 65 edges
2. `useApp()` - 63 edges
3. `lucide-react` - 58 edges
4. `xrayInboundService` - 48 edges
5. `wireguardAndSshService` - 42 edges
6. `routingService` - 39 edges
7. `SornaApiService` - 38 edges
8. `XrayInbound` - 30 edges
9. `RoutingRule` - 25 edges
10. `Modal()` - 24 edges

## Surprising Connections (you probably didn't know these)
- `Windows desktop installer` --conceptually_related_to--> `Narrow Electron IPC bridge`  [INFERRED]
  README.md → docs/INSTALLER-CONTRACT.md
- `Ubuntu provisioner and control plane` --conceptually_related_to--> `Reported control plane capabilities`  [INFERRED]
  README.md → docs/IMPLEMENTATION-STATUS.md
- `NetworkMapProps` --references--> `ServerNode`  [EXTRACTED]
  src/components/common/NetworkMap.tsx → src/types/index.ts
- `RouteSimulatorProps` --references--> `VPNClient`  [EXTRACTED]
  src/components/routing/RouteSimulator.tsx → src/types/index.ts
- `Windows desktop installer` --references--> `Explicitly incomplete platform features`  [EXTRACTED]
  README.md → docs/IMPLEMENTATION-STATUS.md

## Import Cycles
- None detected.

## Communities (30 total, 5 thin omitted)

### Community 0 - "Infrastructure3D"
Cohesion: 0.06
Nodes (74): lucide-react, react, MainExperienceRouter(), ConfirmDialog(), ConfirmDialogProps, calculateDaysRemaining(), ExpiryCountdownBadge(), ExpiryCountdownProps (+66 more)

### Community 1 - "routingService"
Cohesion: 0.05
Nodes (40): BalancersManager(), BalancersManagerProps, ConfigDiffModal(), ConfigDiffModalProps, ImportExportModal(), ImportExportModalProps, OutboundsManager(), OutboundsManagerProps (+32 more)

### Community 2 - "provision"
Cohesion: 0.06
Nodes (62): base64, contextlib, datetime, hashlib, hmac, http_client, http_cookies, http_server (+54 more)

### Community 3 - "main"
Cohesion: 0.05
Nodes (44): {app,BrowserWindow,ipcMain,dialog,session,shell}, fs, home, {installation,ports}, jobs, path, {pathToFileURL}, {randomUUID} (+36 more)

### Community 4 - "xray"
Cohesion: 0.10
Nodes (41): RFC-4122, Props, XrayClientsSection(), Props, XrayConfigDiffModal(), SectionTab, XrayInboundDrawer(), Props (+33 more)

### Community 5 - "wireguardAndSshService"
Cohesion: 0.09
Nodes (12): DEFAULT_SSH_CONFIG, DEFAULT_WG_CONFIG, randomBase64(), wireguardAndSshService, SshActiveSession, SshDaemonConfig, SshInboundListener, SshUserAccount (+4 more)

### Community 6 - "managedDomainService"
Cohesion: 0.09
Nodes (21): RFC-1918, IManagedDomainService, INITIAL_MANAGED_DOMAINS, managedDomainService, src_types_index_acmechallengetype, src_types_index_dnsresolverdiagnostic, src_types_index_manageddomain, src_types_index_manageddomainerror (+13 more)

### Community 7 - "xrayInboundService"
Cohesion: 0.11
Nodes (6): Props, Props, XrayTemplatesView(), xrayInboundService, XrayInbound, XrayInboundTemplate

### Community 8 - "worldMapData"
Cohesion: 0.09
Nodes (29): d3-geo, topojson-client, world-atlas, ConnectionLink, NetworkMap(), NetworkMapProps, bordersMesh, CITY_COORDINATES (+21 more)

### Community 9 - "package"
Cohesion: 0.07
Nodes (27): devDependencies, autoprefixer, canvas-confetti, d3-geo, dotenv, electron, electron-builder, esbuild (+19 more)

### Community 10 - "package"
Cohesion: 0.08
Nodes (23): author, description, main, name, private, type, version, autoprefixer (+15 more)

### Community 11 - "apiService"
Cohesion: 0.11
Nodes (5): QrModalProps, SornaApiService, ProtocolDefinition, SSLCertificate, VPNClient

### Community 12 - "index"
Cohesion: 0.12
Nodes (19): AppContext, AppContextType, WebScreenId, WindowsScreenId, I18nContext, I18nContextType, TranslationKey, translations (+11 more)

### Community 13 - "desktopProvisioning"
Cohesion: 0.14
Nodes (5): WebLoginScreen(), AppProvider(), SSHTestResult, desktopBridge, isLiveServer()

### Community 14 - "initialState"
Cohesion: 0.18
Nodes (15): INITIAL_COUNTRY_PROFILES, DEFAULT_INSTALLATION_DRAFT, INITIAL_CERTIFICATES, INITIAL_CLIENTS, INITIAL_GLOBAL_DNS, INITIAL_LOGS, INITIAL_PANEL_ACCESS, INITIAL_ROUTES (+7 more)

### Community 15 - "package"
Cohesion: 0.12
Nodes (17): build, appId, asar, directories, electronDist, files, npmRebuild, nsis (+9 more)

### Community 16 - "index"
Cohesion: 0.13
Nodes (15): ProvisionEvent, Window, AuthMethod, CertificateType, ClientDevice, ClientSession, ClientStatus, DnsPresetId (+7 more)

### Community 17 - "tsconfig"
Cohesion: 0.12
Nodes (15): compilerOptions, allowImportingTsExtensions, allowJs, experimentalDecorators, isolatedModules, jsx, lib, module (+7 more)

### Community 18 - "INSTALLER-CONTRACT"
Cohesion: 0.22
Nodes (10): Reported control plane capabilities, Explicitly incomplete platform features, Reported local validation, SSH host key verification, Narrow Electron IPC bridge, Production readiness validation, Review-driven installation, Ubuntu target requirements (+2 more)

### Community 19 - "package"
Cohesion: 0.22
Nodes (9): scripts, build, clean, desktop, dev, lint, package:win, preview (+1 more)

### Community 21 - "helpDocs"
Cohesion: 0.33
Nodes (5): getHelpArticles(), HELP_ARTICLES, HELP_ARTICLES_EN, HELP_ARTICLES_FA, HelpArticle

### Community 22 - "package"
Cohesion: 0.40
Nodes (4): ref_path, @tailwindcss/vite, vite, @vitejs/plugin-react

### Community 23 - "apiService"
Cohesion: 0.40
Nodes (3): Props, Props, ServerNode

### Community 24 - "package"
Cohesion: 0.50
Nodes (3): react-dom, App(), src_index

### Community 25 - "package"
Cohesion: 0.67
Nodes (3): dependencies, ssh2, zod

## Knowledge Gaps
- **197 isolated node(s):** `{app,BrowserWindow,ipcMain,dialog,session,shell}`, `path`, `fs`, `{pathToFileURL}`, `{randomUUID}` (+192 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 273 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **5 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `react` connect `Infrastructure3D` to `routingService`, `xray`, `managedDomainService`, `xrayInboundService`, `worldMapData`, `package`, `index`, `desktopProvisioning`, `package`?**
  _High betweenness centrality (0.180) - this node is a cross-community bridge._
- **Why does `lucide-react` connect `Infrastructure3D` to `routingService`, `xray`, `managedDomainService`, `xrayInboundService`, `worldMapData`, `package`, `desktopProvisioning`?**
  _High betweenness centrality (0.132) - this node is a cross-community bridge._
- **Why does `wireguardAndSshService` connect `wireguardAndSshService` to `Infrastructure3D`, `initialState`?**
  _High betweenness centrality (0.068) - this node is a cross-community bridge._
- **What connects `{app,BrowserWindow,ipcMain,dialog,session,shell}`, `path`, `fs` to the rest of the system?**
  _197 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Infrastructure3D` be split into smaller, more focused modules?**
  _Cohesion score 0.060109289617486336 - nodes in this community are weakly interconnected._
- **Should `routingService` be split into smaller, more focused modules?**
  _Cohesion score 0.05277777777777778 - nodes in this community are weakly interconnected._
- **Should `provision` be split into smaller, more focused modules?**
  _Cohesion score 0.05775803144224197 - nodes in this community are weakly interconnected._

Semantic extraction used a host subagent; provider token usage was unavailable. Zero counters mean unmeasured, not zero cost. Graph indexes the current detected code corpus and installer documentation; graph structure is not deployment validation.

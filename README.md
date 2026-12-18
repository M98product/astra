# Astra Sentinel — Le pare-feu IA de votre wallet

Wallet non-custodial sur **Robinhood Chain** (L2 Ethereum, Arbitrum Orbit, gas en ETH). Chaque transaction est analysée **avant la signature** : décodage, simulation on-chain, détection des autorisations piégées et des adresses empoisonnées, score d'exposition quantique. **Astra Core**, l'assistant intégré, explique chaque verdict en français.

- `/`, `/how`, `/security`, `/docs` : site de présentation (en anglais)
- `/app` : l'application (création du wallet, envoi, réception, analyse, Astra Core, réglages)
- `/app?demo=1` : la démo (wallet fictif, attaques simulées en direct, rien n'est envoyé)

## Réglage rapide : l'adresse du contrat (CA)

La pastille **CA** dans l'en-tête, à côté du bouton de démo, se règle dans un seul fichier : [`astra/js/config.js`](https://github.com/M98product/astra/edit/main/astra/js/config.js). Ouvrez ce lien, collez l'adresse entre les guillemets de `ca: ''`, puis cliquez sur **Commit changes**. Vercel redéploie tout seul. Tant que la valeur est vide, la pastille affiche « CA · soon ».

## Lancer le projet

### En local

```bash
cp .env.example .env      # puis renseigner GROQ_API_KEY
npm run dev               # → http://localhost:3000
npm test                  # tests du moteur de règles et des routes
```

Node 18 ou plus. Aucune dépendance à installer : le serveur n'utilise que la bibliothèque standard, et le navigateur charge `ethers` et `qrcode` depuis `astra/vendor/` (aucun CDN).

### Sur Vercel

Le dépôt est déjà configuré (`vercel.json`) : le dossier `astra/` est servi comme site statique, et `api/[op].js` est une fonction serveur.
Ajoutez les variables dans **Vercel → Project → Settings → Environment Variables**, puis redéployez.

## Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `GROQ_API_KEY` | Pour le chat | Clé de l'API Groq (https://console.groq.com/keys). Fait fonctionner Astra Core. Sans elle, le pare-feu marche quand même, seul le chat est désactivé (la démo répond alors avec des réponses préparées). |
| `GROQ_MODEL` | Non | Modèle utilisé (défaut `llama-3.3-70b-versatile`). |
| `ROBINHOOD_RPC_MAINNET` / `ROBINHOOD_RPC_TESTNET` | Recommandé en production | RPC dédiés (Alchemy, Chainstack, QuickNode…). Sans valeur : RPC publics de Robinhood Chain, partagés et limités. |
| `RATE_LIMIT_PER_MIN` / `CHAT_LIMIT_PER_MIN` | Non | Limites par IP (120 et 12 par défaut). |

Toutes ces valeurs restent côté serveur : le navigateur ne les voit jamais.

## Réseaux

| | Chain ID | RPC public | Explorateur |
|---|---|---|---|
| Robinhood Chain Testnet (par défaut) | 46630 | `https://rpc.testnet.chain.robinhood.com` | `explorer.testnet.chain.robinhood.com` |
| Robinhood Chain | 4663 | `https://rpc.mainnet.chain.robinhood.com` | `robinhoodchain.blockscout.com` |

## Comment ça marche

1. **Création du wallet** dans le navigateur (`ethers.Wallet.createRandom`) : 12 mots, vérification de 3 mots, puis chiffrement **AES-256-GCM** avec une clé dérivée du mot de passe par **PBKDF2-SHA256, 600 000 itérations** (Web Crypto). Seule la version chiffrée est stockée, dans `localStorage`. Deux adresses sont dérivées : **Main** (`m/44'/60'/0'/0/0`) et **Vault** (`…/0/1`).
2. **Analyse avant signature** (`POST /api/analyze`) : le serveur lit la chaîne (code du destinataire, solde, simulation `eth_estimateGas`, fiche Blockscout si disponible) puis applique des règles déterministes (`lib/analyze.js`) : autorisation illimitée, autorisation donnée à un wallet, `setApprovalForAll`, Permit, adresse sosie d'un contact connu, contrat non vérifié, simulation en échec, solde insuffisant, etc.
3. **Verdict** : sûr / prudence / bloqué. En cas de blocage, signer exige de taper `SIGN ANYWAY`.
4. **Astra Core** (`POST /api/chat`) reçoit le verdict comme contexte et l'explique. Il ne décide jamais du verdict.
5. **Signature** sur l'appareil, puis diffusion via `/api/rpc`, un proxy JSON-RPC qui n'accepte que des méthodes de lecture et `eth_sendRawTransaction`.

### Score quantique

Tout compte ECDSA peut en théorie être cassé par un ordinateur quantique suffisant **une fois sa clé publique connue**, c'est-à-dire après sa première signature. Le score (`/api/quantum`) part de 90 (jamais 100 : ECDSA n'est pas post-quantique), perd 45 points si l'adresse a déjà signé et 10 de plus si des fonds y dorment. D'où l'adresse **Vault** : elle reçoit sans jamais signer.

## API

| Route | Méthode | Rôle |
|---|---|---|
| `/api/status` | GET | Astra Core configuré ? réseaux |
| `/api/account?net&address` | GET | Solde, nonce, dernières transactions (Blockscout) |
| `/api/quantum?net&address` | GET | Score de préparation quantique |
| `/api/analyze` | POST | `{net, from, to, value, data, known[]}` ou `{net, hash}` → verdict |
| `/api/evaluate` | POST | Moteur de règles sur des faits fournis (utilisé par la démo) |
| `/api/chat` | POST | `{messages, context}` → réponse d'Astra Core |
| `/api/rpc?net` | POST | Proxy JSON-RPC filtré |

## Structure

| Chemin | Contenu |
|---|---|
| `astra/` | Site statique : `index.html`, `how.html`, `security.html`, `docs.html`, `app.html`, `404.html`, `css/`, `js/`, `img/`, `fonts/` (Geist, OFL), `vendor/` (ethers 6.13.4, qrcode-generator 1.4.4) |
| `api/[op].js` | Point d'entrée Vercel |
| `lib/` | `router.js`, `chain.js` (RPC + explorateur), `analyze.js` (règles + score quantique), `ai.js` (Astra Core) |
| `scripts/dev.mjs` | Serveur local |
| `test/` | Tests (`node --test`) |
| `astra/img/` | Logo : `symbol.svg` / `symbol.png` (icône carrée), `mark.svg` (favicon), `logo.svg` (version longue), `og.png` |

## Limites connues (bêta)

- Pas d'audit de sécurité. Testez d'abord sur le testnet et n'engagez que des montants que vous pouvez perdre.
- Astra protège les transactions signées **depuis Astra**. Il ne peut ni bloquer une transaction signée dans un autre wallet, ni annuler une transaction déjà diffusée.
- L'historique et le statut « vérifié » des contrats dépendent de l'API Blockscout de l'explorateur ; s'ils sont indisponibles, l'analyse continue sans eux.
- Les limites de débit sont gardées en mémoire, par instance serverless.

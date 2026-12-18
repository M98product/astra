# Astrawall — Le pare-feu IA de votre wallet Solana

Wallet non-custodial sur **Solana**. Chaque transaction est analysée **avant la signature** : décodage de chaque instruction, simulation sur Solana, détection des prises de contrôle de comptes de tokens, des délégations illimitées, des nonces durables et des adresses empoisonnées. **Astra Core**, l'assistant intégré, explique chaque verdict.

- `/`, `/how`, `/security`, `/docs` : site de présentation (en anglais)
- `/app` : l'application (création du wallet, envoi de SOL, réception, analyse, Astra Core, réglages)
- `/app?demo=1` : la démo (wallet fictif, attaques simulées en direct, rien n'est envoyé)

## Réglage rapide : l'adresse du contrat (CA)

La pastille **CA** dans l'en-tête, à côté du bouton de démo, se règle dans un seul fichier : [`astra/js/config.js`](https://github.com/M98product/astra/edit/main/astra/js/config.js). Ouvrez ce lien, collez l'adresse entre les guillemets de `ca: ''`, puis cliquez sur **Commit changes**. Vercel redéploie tout seul. Tant que la valeur est vide, la pastille affiche « CA · soon ».

## Lancer le projet

### En local

```bash
cp .env.example .env      # puis renseigner GROQ_API_KEY
npm run dev               # → http://localhost:3000
npm test                  # tests du décodeur, du moteur de règles et des routes
```

Node 18 ou plus. Aucune dépendance à installer : le serveur n'utilise que la bibliothèque standard, et le navigateur charge `@solana/web3.js`, `ethers` (phrase BIP39) et `qrcode` depuis `astra/vendor/` (aucun CDN).

### Sur Vercel

Le dépôt est déjà configuré (`vercel.json`) : le dossier `astra/` est servi comme site statique, et `api/[op].js` est une fonction serveur.
Ajoutez les variables dans **Vercel → Project → Settings → Environment Variables**, puis redéployez.

## Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `GROQ_API_KEY` | Pour le chat | Clé de l'API Groq (https://console.groq.com/keys). Fait fonctionner Astra Core. Sans elle, le pare-feu marche quand même, seul le chat est désactivé (la démo répond alors avec des réponses préparées). |
| `GROQ_MODEL` | Non | Modèle utilisé (défaut `llama-3.3-70b-versatile`). |
| `SOLANA_RPC_MAINNET` / `SOLANA_RPC_DEVNET` | **Fortement recommandé** | RPC dédiés (Helius, QuickNode, Triton…). Les RPC publics de Solana sont très limités en débit et refusent souvent les requêtes venant de serveurs. |
| `RATE_LIMIT_PER_MIN` / `CHAT_LIMIT_PER_MIN` | Non | Limites par IP (120 et 12 par défaut). |

Toutes ces valeurs restent côté serveur : le navigateur ne les voit jamais.

## Réseaux

| | RPC public | Explorateur |
|---|---|---|
| Solana Mainnet (par défaut) | `https://api.mainnet-beta.solana.com` | `solscan.io` |
| Solana Devnet | `https://api.devnet.solana.com` | `solscan.io/?cluster=devnet` |

## Comment ça marche

1. **Création du wallet** dans le navigateur : phrase BIP39 de 12 mots, vérification de 3 mots, puis chiffrement **AES-256-GCM** avec une clé dérivée du mot de passe par **PBKDF2-SHA256, 600 000 itérations** (Web Crypto). Seule la version chiffrée est stockée, dans `localStorage`. Deux comptes sont dérivés en SLIP-0010 Ed25519, avec les mêmes chemins que Phantom et Solflare : **Main** (`m/44'/501'/0'/0'`) et **Vault** (`m/44'/501'/1'/0'`). Un wallet créé avec l'ancienne version (EVM) est repris automatiquement : la même phrase est redérivée pour Solana au déverrouillage.
2. **Analyse avant signature** (`POST /api/analyze`) : le navigateur construit la transaction et l'envoie, non signée, en base64. Le serveur la décode (`lib/solana-tx.js` : legacy et v0, System, SPL Token, Token-2022, compute budget, memo), la simule avec `simulateTransaction` en lisant le solde après simulation, puis applique des règles déterministes (`lib/analyze.js`) : `setAuthority` AccountOwner, `assign` du compte, délégation illimitée, nonce durable, adresse sosie d'un contact connu, sortie de SOL cachée, programme inconnu, simulation en échec, solde insuffisant, etc.
3. **Verdict** : sûr / prudence / bloqué. En cas de blocage, signer exige de taper `SIGN ANYWAY`.
4. **Astra Core** (`POST /api/chat`) reçoit le verdict comme contexte et l'explique. Il ne décide jamais du verdict.
5. **Signature** sur l'appareil, puis envoi via `/api/rpc`, un proxy JSON-RPC qui n'accepte que des méthodes de lecture, `simulateTransaction` et `sendTransaction`.

### Risque quantique

Sur Solana, une adresse est sa clé publique : elle est donc toujours visible, et Ed25519 n'est pas post-quantique. Aucun wallet Solana n'est « anti-quantique » aujourd'hui. Astrawall ne le prétend pas : il affiche à la place la répartition entre Main et Vault, pour garder l'essentiel des fonds sur un compte qui signe très peu.

## API

| Route | Méthode | Rôle |
|---|---|---|
| `/api/status` | GET | Astra Core configuré ? réseaux |
| `/api/account?net&address` | GET | Solde en lamports, dernières signatures |
| `/api/analyze` | POST | `{net, tx (base64), user, known[]}` ou `{net, signature}` → verdict |
| `/api/evaluate` | POST | Moteur de règles sur des instructions déjà décodées (utilisé par la démo) |
| `/api/chat` | POST | `{messages, context}` → réponse d'Astra Core |
| `/api/rpc?net` | POST | Proxy JSON-RPC Solana filtré |

## Structure

| Chemin | Contenu |
|---|---|
| `astra/` | Site statique : `index.html`, `how.html`, `security.html`, `docs.html`, `app.html`, `404.html`, `css/`, `js/`, `img/`, `fonts/` (Geist, OFL), `vendor/` (@solana/web3.js 1.99, ethers 6.13.4, qrcode-generator 1.4.4) |
| `api/[op].js` | Point d'entrée Vercel |
| `lib/` | `router.js`, `chain.js` (RPC + base58), `solana-tx.js` (décodeur de transactions), `analyze.js` (règles), `ai.js` (Astra Core) |
| `scripts/dev.mjs` | Serveur local |
| `test/` | Tests (`node --test`) ; `fixtures.json` contient des transactions construites avec `@solana/web3.js` |
| `astra/img/` | Logo : `symbol.svg` / `symbol.png` (icône carrée), `mark.svg` (favicon), `logo.svg` (version longue), `og.png` |

## Limites connues (bêta)

- Pas d'audit de sécurité. Testez d'abord sur Devnet et n'engagez que des montants que vous pouvez perdre.
- Astrawall protège les transactions signées **depuis Astrawall**. Il ne peut ni bloquer une transaction signée dans un autre wallet, ni annuler une transaction déjà confirmée.
- L'envoi depuis l'app ne gère que les transferts de SOL. Les transactions de dApps peuvent être collées dans **Analyse**, mais l'app ne les signe pas.
- Les comptes chargés depuis des tables de correspondance (v0) ne sont pas résolus un par un.
- Les limites de débit sont gardées en mémoire, par instance serverless.

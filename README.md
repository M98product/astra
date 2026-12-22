# Astra — le chat où une bande de personnages te répond

## 👉 [Mettre le CA](https://github.com/M98product/astra/edit/main/astra/js/config.js)

Cliquez sur ce lien, collez l'adresse entre les guillemets de `ca: ''`, puis **Commit changes**. Le site se met à jour tout seul en une minute environ : la pastille affiche l'adresse, une carte avec un bouton **Copy** apparaît dans #general et #astra, et la bande se met à parler du lancement.

Un chat d'IA en salons, un peu comme Discord : des salons avec leurs petits symboles, des messages privés, et neuf personnages en peluche qui répondent, chacun avec son caractère et sa spécialité. Quand personne n'écrit, ils discutent entre eux. Le site est en anglais.

## Réglage rapide : le coin

Tout se règle dans un seul fichier : [`astra/js/config.js`](https://github.com/M98product/astra/edit/main/astra/js/config.js). Ouvrez ce lien, remplissez les valeurs entre les guillemets, puis cliquez sur **Commit changes**. Vercel redéploie tout seul.

| Valeur | Effet |
|---|---|
| `ca` | L'adresse du contrat, dans la pastille en haut à droite (un clic la copie). Vide : « CA · soon ». |
| `ticker` | Le ticker, affiché à côté du nom (`ASTRA` donne « $ASTRA »). |
| `chain` | La blockchain, que les personnages peuvent citer. |
| `buyUrl`, `buyLabel` | Un bouton vers la page où trouver le coin (lien `https://` complet). |

Les personnages ne connaissent du coin que ces valeurs. Ils ont pour consigne de ne jamais inventer de prix, de cotation ou de partenariat, et de ne donner aucun conseil d'achat.

| | Personnage | Spécialité |
|---|---|---|
| Pouf | nuage blanc | un peu de tout |
| Brume | bleue, béret noir | les mots |
| Tuile | violet, yeux sur tiges | le code |
| Zest | orange, pâquerette | les idées |
| Abel | triangle jaune, lunettes rondes | les chiffres |
| Nilo | grenouille verte | la cuisine |
| Coco | lapine rose, nœud | les gens |
| Lagon | turquoise, casquette | les voyages |
| Cora | cœur magenta, lunettes de soleil | musique et films |

Dans un salon, le personnage le mieux placé répond. Pour en appeler un, on clique dessus ou on écrit `@Tuile`.

**La bande parle toute seule** : dans un salon, si l'onglet est visible et que personne n'écrit, deux personnages échangent quelques messages toutes les 30 à 50 secondes. Ça s'arrête après 5 échanges sans signe de vie (pour ne pas consommer la clé d'API sur un onglet oublié) et ça reprend au premier clic. L'interrupteur « The crew chats on its own » le coupe.

## Si le site dit « The crew is talking to a lot of people »

C'est la limite de votre compte **Groq**, partagée par tous les visiteurs. Le plan gratuit donne 8 000 tokens par minute et 200 000 par jour pour chaque modèle. Passez au plan **Developer** sur https://console.groq.com/settings/billing/plans et fixez-y un plafond de dépense. Aucun changement de code n'est nécessaire.

## Lancer le projet

### En local

```bash
cp .env.example .env      # puis renseigner GROQ_API_KEY
npm run dev               # → http://localhost:3000
npm test
```

Node 18 ou plus. Aucune dépendance à installer : le serveur n'utilise que la bibliothèque standard, et le site n'appelle aucun CDN (police Figtree et images servies depuis `astra/`).

### Sur Vercel

Le dépôt est déjà configuré (`vercel.json`) : le dossier `astra/` est servi comme site statique, et `api/[op].js` est une fonction serveur. Chaque commit sur `main` redéploie le site.

Ajoutez la clé dans **Vercel → Project → Settings → Environment Variables**, puis redéployez.

## Variables d'environnement

| Variable | Obligatoire | Rôle |
|---|---|---|
| `GROQ_API_KEY` | Oui | Clé de l'API Groq (https://console.groq.com/keys). Sans elle, le site s'affiche mais la bande ne répond pas. |
| `GROQ_MODEL` | Non | Modèle utilisé (défaut `openai/gpt-oss-120b`). |
| `TOKENS_PER_DAY` | Non | Tokens par jour et par visiteur (défaut 50 000). Une même connexion internet est plafonnée à dix fois ce chiffre. Les bavardages automatiques s'arrêtent à 60 %, le reste est gardé pour les questions. |
| `CHAT_LIMIT_PER_MIN` | Non | Messages par minute et par visiteur (défaut 12). |

Ces valeurs restent côté serveur : le navigateur ne les voit jamais.

## Comment ça marche

1. **Le navigateur** garde tout : salons, messages, réactions et brouillons sont dans `localStorage`. Il n'y a ni compte ni base de données, donc les conversations ne suivent pas d'un appareil à l'autre.
2. **Un message** part vers `POST /api/chat` avec le nom du salon, les personnages présents et les derniers messages (24 au plus).
3. **Le serveur** (`lib/chat.js`) ne garde que les personnages connus, borne les textes, écrit les consignes à partir de `astra/js/crew.js` et appelle Groq. La réponse revient en flux, morceau par morceau.
4. **La réponse** est découpée par `[[Nom]]` : chaque prise de parole s'affiche avec son personnage, qui sautille pendant qu'il écrit.

## API

| Route | Méthode | Rôle |
|---|---|---|
| `/api/status` | GET | La clé est-elle configurée ? Quel modèle ? |
| `/api/chat` | POST | `{room: {name, dm}, who: [ids], messages: [{w, t}], auto}` → texte en flux (`auto: true` : la bande parle toute seule) |

## Structure

| Chemin | Contenu |
|---|---|
| `astra/index.html` | La page (styles compris) |
| `astra/js/app.js` | L'interface : salons, messages, réactions |
| `astra/docs.html` | La page Docs : guide, mentions légales, confidentialité, conditions. L'éditeur se remplit dans `config.js`, partie `legal`. |
| `astra/js/story.js` | La vie de la bande : relations, blagues récurrentes, épisodes |
| `astra/js/updates.js` | La liste derrière le bouton « Updates » |
| `astra/js/config.js` | Les réglages du coin (CA, ticker, lien) |
| `astra/js/crew.js` | La bande : noms, spécialités, caractères, consignes. Partagé avec le serveur. |
| `astra/img/` | Les personnages (`.webp`), l'affiche (`banner.webp`, `og.png`), l'icône |
| `astra/fonts/` | Figtree (licence OFL) |
| `api/[op].js` | Point d'entrée Vercel |
| `lib/` | `router.js` (routes, limite par IP), `chat.js` (appel à Groq) |
| `scripts/dev.mjs` | Serveur local |
| `test/` | Tests (`node --test`) |

Pour changer un personnage, son caractère ou ajouter un salon de départ : `astra/js/crew.js` et le début de `astra/js/app.js`.

## L'ancien wallet

Jusqu'au 22 décembre 2026, ce dépôt contenait Astrawall, un wallet Solana. Tout son code est conservé sur la branche [`astrawall-wallet`](https://github.com/M98product/astra/tree/astrawall-wallet).

Le nouveau site ne touche pas aux données du wallet restées dans le navigateur, mais il n'y a plus de page pour les ouvrir. Un wallet créé avec Astrawall se récupère avec sa phrase de 12 mots dans Phantom ou Solflare (mêmes chemins de dérivation).

## Limites connues

- Pas de comptes : chacun a ses propres salons, dans son navigateur.
- Les limites (messages et tokens) sont gardées en mémoire, par instance serverless : elles freinent les abus sans être infranchissables. Fixez aussi un plafond de dépense dans la console Groq.
- Les personnages sont des IA : ils peuvent se tromper.

// UI strings in English (default) and Spanish. No library: a flat dictionary,
// the current language in a module variable (read at render time) and in
// localStorage. App re-renders the whole tree when the language changes.
import { Fragment, type ReactNode } from "react";

export type Lang = "en" | "es";
const STORAGE_KEY = "candle-clash:lang";

const en = {
  "brand.sub": "card duels on live prices · MagicBlock devnet",
  "lang.switch": "Language",
  "stat.funds.title": "Table: cUSDC in your game account on the Ephemeral Rollup, ready to play. Wallet: cUSDC in your Phantom wallet (devnet).",
  "stat.table": "Table",
  "stat.wallet": "Wallet",
  "stat.record.title": "Wins / losses",
  "stat.record": "{w}W · {l}L",
  "session.until": "session until",
  "wallet.logout": "{addr} · log out",
  "common.close": "Close",

  "noPhantom.title": "You need Phantom",
  "noPhantom.body":
    "Install {phantom} and turn on test networks: Settings → Developer Settings → Testnet Mode → Solana Devnet. Then reload this page.",
  "noPhantom.mobile": "On a phone, open this page in the Phantom app's built-in browser.",

  "hero.title": "Build your deck. Call the candle. Win the arena.",
  "hero.body": "Every card is an asset (SOL, BTC, ETH, BONK, PEPE). Pick three, call each LONG or SHORT and stake test cUSDC against the bot for 60 seconds on MagicBlock oracle prices inside the Ephemeral Rollup. Cash out to your wallet whenever you want.",
  "quick.title": "Try it in under 2 minutes:",
  "quick.1": "In Phantom, turn on **Testnet Mode** and pick **Solana Devnet** (Settings → Developer Settings).",
  "quick.2": "Connect. If you have no devnet SOL, a button gets you {n} SOL for free (or use {faucet}). Test cUSDC comes from the in-app faucet.",
  "quick.3": "Sign **once** (player + 24 h session + 100 test cUSDC on the table). Then open a pack and start a 60 s duel, with no more Phantom popups.",
  "hero.connect": "Connect Phantom",
  "loading.account": "Reading your account…",
  "loading.player": "Loading your player from the ER…",

  "tabs.collection": "Collection",
  "tabs.duel": "Duel",
  "activity.title": "Activity",
  "activity.forget": "forget session",
  "activity.forget.title": "Forgets this browser's session key",

  "log.signedOnce": "{label}: signed once",
  "log.playerOnEr": "Player available on the ER in {s} s",
  "log.packVrf": "Pack VRF callback in {s} s",
  "log.packRefunded": "Pack refunded",
  "log.botVrf": "Bot VRF callback in {s} s: the duel starts!",
  "log.duelCancelled": "Duel cancelled and refunded",
  "log.duelSettled": "Duel settled manually",
  "log.airdrop": "Airdrop of {n} devnet SOL in {s} s",
  "log.deposited": "{amount} cUSDC on the table",
  "log.cashedOut": "{amount} cUSDC back in your wallet",
  "log.owedClaimed": "Owed cUSDC claimed",
  "log.duelExpired": "Stale duel expired: the stake is claimable",
  "log.sold": "Sold {card} for {amount} cUSDC",
  "err.noSession": "no session",
  "err.duelNotRegistered": "The duel was not registered",
  "err.noSolHint": "You need devnet SOL: use \"Get 1 devnet SOL\" or {faucet}.",
  "err.airdropLimit": "airdrop limit reached, try again in a while",
  "err.timeout": "Timed out waiting for {what}",
  "err.expired": "the signature expired before it could be sent, try again",
  "err.expiredRetry": "The signature took too long and the transaction expired (devnet blockhashes last about a minute). Nothing was charged: Phantom will ask you to sign again ({n}/{max}).",
  "wait.playerOnEr": "the ER to clone your player",
  "wait.packVrf": "the pack VRF callback",
  "wait.botVrf": "the bot's deck (VRF)",
  "wait.airdrop": "the airdrop",
  "wait.tableOnEr": "the ER to open your table balance",
  "wait.cashOut": "the cUSDC to reach your wallet",
  "wait.walletOnEr": "your wallet's cUSDC account on the ER",
  "wait.cashOutEr": "the cUSDC to leave the game account",

  "tx.onboardNew": "Create player + delegate + session",
  "tx.onboardDelegate": "Delegate + session",
  "tx.onboardSession": "New session",
  "tx.openPack": "Open pack",
  "tx.cancelPack": "Refund pack",
  "tx.startDuel": "Duel vs bot ({stake} cUSDC)",
  "tx.cancelDuel": "Cancel duel without VRF",
  "tx.settleDuel": "Settle duel (manual)",
  "tx.sellCard": "Sell card",
  "tx.faucetDeposit": "Get 100 test cUSDC + deposit",
  "tx.deposit": "Deposit cUSDC on the table",
  "tx.withdraw": "Withdraw cUSDC to the wallet",
  "tx.openWalletOnEr": "Open your wallet's cUSDC account on the ER (first cash out only)",
  "tx.cashOutEr": "Cash out {amount} cUSDC: game account → your wallet (ER)",
  "tx.claimOwed": "Claim owed cUSDC",
  "tx.expireDuel": "Expire stale duel",

  "onb.titleNew": "Enter the arena",
  "onb.titleRenew": "Renew your session",
  "onb.subNew": "Phantom asks once and signs it all ({n} transactions in one popup).",
  "onb.subNewOne": "It all goes in one transaction: sign once and you're in.",
  "onb.subRenew": "Your session expired or belongs to another browser. One signature and you keep playing.",
  "onb.step1": "Create your player with 3 starter cards (init_player)",
  "onb.step2": "Delegate it to MagicBlock's Ephemeral Rollup to play in real time (delegate_player)",
  "onb.step3": "Authorize a session key for 24 h: no more Phantom signatures",
  "onb.stepCash": "Get 100 test cUSDC from the faucet and put them in your game account on the table (eSPL deposit into the ER)",
  "onb.stepDeposit": "Put the {amount} cUSDC in your wallet on the table (eSPL deposit into the ER)",
  "onb.noUsdc": "No cUSDC to deposit (faucet used up): you can enter and deposit later.",
  "onb.waitingEr": "Waiting for the ER to clone your player…",
  "onb.busy": "Signing and confirming…",
  "onb.signSession": "Sign session",
  "onb.signEnter": "Sign and enter",
  "onb.balance": "Devnet balance: {sol} SOL. If Phantom warns the transaction may fail, check it is on Solana Devnet.",

  "funds.empty": "Your wallet has no SOL on devnet",
  "funds.low": "You need more devnet SOL (you have {sol})",
  "funds.why": "Candle Clash runs on **Solana devnet**: mainnet SOL doesn't work here. Entering takes about {min} devnet SOL (it's free).",
  "funds.step1":
    "In Phantom: **Settings → Developer Settings → Testnet Mode** on, network **Solana Devnet**. If Phantom shows a balance and this page shows 0, it is on Mainnet.",
  "funds.step2": "Get test SOL:",
  "funds.airdrop": "Get 1 devnet SOL",
  "funds.airdropBusy": "Requesting…",
  "funds.airdropFailed": "The airdrop failed ({reason}). Use the faucet in step 3.",
  "funds.step3": "If the button fails: open {faucet}, choose Devnet and paste your address {address}",
  "funds.copy": "copy",
  "funds.copied": "copied ✓",
  "funds.copyTitle": "Copy address",
  "funds.auto": "The balance updates by itself every few seconds.",
  "cash.title": "Your cUSDC",
  "cash.what": "cUSDC is a devnet test token: real token mechanics, no real money. Your table balance sits in your game account, a token account only the Candle Clash program can move (you never approve any key), inside MagicBlock's Ephemeral Rollup: packs, stakes and payouts move it instantly.",
  "cash.wallet": "Wallet (devnet)",
  "cash.table": "On the table (ER)",
  "cash.faucet": "Get 100 test cUSDC",
  "cash.faucetWait": "Faucet again in {m}:{s}",
  "cash.faucetUsed": "Faucet used ({n}/{n})",
  "cash.faucetLeft": "{n} of {max} claims left",
  "cash.deposit": "Deposit {amount}",
  "cash.cashOut": "Cash out {amount}",
  "cash.inTransit": "{amount} cUSDC are on their way to your wallet (an earlier cash out did not finish). Cash out brings them back.",
  "cash.duelLock": "Cash out when the duel is over.",
  "cash.owed": "The vault owes you {amount} cUSDC from a duel that expired unsettled.",
  "cash.claim": "Claim",
  "cash.busy": "Signing…",
  "cash.notOpen": "Not on the table yet",

  "col.title": "Collection",
  "col.sub": "{n}/{max} cards · power multiplies the price move in a duel",
  "col.opening": "Opening… (VRF)",
  "col.open": "Open pack · {price} cUSDC",
  "col.full": "Collection full: sell a card to make room",
  "col.poor": "Not enough cUSDC on the table",
  "col.pending": "A pack is waiting for its VRF callback ({s} s).",
  "col.refund": "Refund {price} cUSDC",
  "col.refundLater": " You can refund it after {s} s.",
  "col.revealTitle": "Pack opened!",
  "col.revealSub": "Rarity decided by MagicBlock VRF: 70 / 22 / 7 / 1 %",
  "col.revealAll": "Reveal all",
  "col.toCollection": "To the collection",
  "col.sellMode": "Sell cards",
  "col.sellDone": "Done",
  "col.sellHint": "Pick a card to sell it for cUSDC. Prices: {prices}.",
  "col.sellDuel": "Cards can't be sold during a duel.",
  "col.sellMin": "Keep at least {n} cards to build a deck.",
  "col.sellBadge": "+{amount}",
  "col.sellConfirm": "Sell {card} for {amount} cUSDC? The card is burned.",
  "col.sellYes": "Sell",
  "col.sellNo": "Cancel",
  "col.selling": "Selling…",

  "duel.title": "Build a duel vs the bot",
  "duel.sub":
    "Pick {n} cards and call whether each asset goes up (LONG) or down (SHORT) in the next 60 s. The bot gets a random deck (VRF).",
  "duel.slot": "Card {n}",
  "duel.remove": "remove",
  "duel.direction": "Direction {asset}",
  "duel.stake": "Stake (cUSDC)",
  "duel.max": "max",
  "duel.payout": "Win and you get {win} · tie: refund · vault can cover up to {reserve}",
  "duel.errStake": "Stake must be between {min} and {max} cUSDC",
  "duel.errChips": "You don't have that much cUSDC on the table",
  "duel.errReserve": "The table vault can't cover it",
  "duel.busy": "Requesting the bot's deck (VRF)…",
  "duel.go": "Duel!",
  "duel.yourCollection": "Your collection",

  "live.shuffling": "Shuffling the bot's deck (VRF)… {s} s",
  "live.vrfCancel": "The VRF didn't arrive: cancel and refund",
  "live.settling": "Time. Settling with the MagicBlock crank…",
  "live.settleManual": "Settle manually",
  "live.expire": "Nobody settled this duel in time: expire it to get your stake back",
  "live.you": "You",
  "live.bot": "Bot",
  "live.chips": "cUSDC",
  "live.stakeLine": "Stake {stake} cUSDC per side · damage in points = move in bps × direction × power",
  "live.estimate": " · live score estimated from the ER oracle",
  "live.void": "The duel was voided (settled too late): both stakes were refunded.",
  "live.match": "✓ Matches the score recorded on-chain. ",
  "live.mismatch": "⚠ Does not match the on-chain score. ",
  "live.finalFrom": "End prices read from the log of the {tx}.",
  "live.settleTx": "settlement transaction",
  "live.missing": "Couldn't find the settlement transaction to show the end prices.",
  "live.searching": "Looking up the end prices of the settlement…",
  "live.newDuel": "New duel",
  "live.th.card": "Card",
  "live.th.dir": "Dir.",
  "live.th.start": "Start",
  "live.th.end": "End",
  "live.th.move": "Move",
  "live.th.damage": "Damage",
  "live.total": "Total",
  "live.why.bothLostWin": "Both lost points, but you lost less than the bot {pair}.",
  "live.why.bothLostLose": "Both lost points, but the bot lost less than you {pair}.",
  "live.why.bothLostTie": "Both lost exactly the same {pair}.",
  "live.why.noMove": "No price moved enough: nobody dealt damage.",

  "card.power": "Power",
  "rarity.0": "Common",
  "rarity.1": "Rare",
  "rarity.2": "Epic",
  "rarity.3": "Legendary",
  "winner.0": "Tie",
  "winner.1": "You won",
  "winner.2": "The bot won",
  "winner.3": "Void (refund)",
};

export type Key = keyof typeof en;

const es: Record<Key, string> = {
  "brand.sub": "duelos de cartas con precios en vivo · MagicBlock devnet",
  "lang.switch": "Idioma",
  "stat.funds.title": "Mesa: cUSDC en tu cuenta de juego en el Ephemeral Rollup, listos para jugar. Wallet: cUSDC en tu wallet Phantom (devnet).",
  "stat.table": "Mesa",
  "stat.wallet": "Wallet",
  "stat.record.title": "Victorias / derrotas",
  "stat.record": "{w}V · {l}D",
  "session.until": "sesión hasta",
  "wallet.logout": "{addr} · salir",
  "common.close": "Cerrar",

  "noPhantom.title": "Necesitas Phantom",
  "noPhantom.body":
    "Instala {phantom} y actívale la red de pruebas: Ajustes → Configuración de desarrollador → Modo testnet → Solana Devnet. Luego recarga esta página.",
  "noPhantom.mobile": "En el celular, abre esta página desde el navegador integrado de la app de Phantom.",

  "hero.title": "Arma tu mazo. Apuesta a la vela. Gana la arena.",
  "hero.body": "Cada carta es un activo (SOL, BTC, ETH, BONK, PEPE). Elige tres, decide LONG o SHORT y apuesta cUSDC de prueba contra el bot durante 60 segundos con precios del oracle de MagicBlock dentro del Ephemeral Rollup. Retira a tu wallet cuando quieras.",
  "quick.title": "Pruébalo en menos de 2 minutos:",
  "quick.1":
    "En Phantom, activa **Modo testnet** y elige **Solana Devnet** (Ajustes → Configuración de desarrollador).",
  "quick.2": "Conecta. Si no tienes SOL de devnet, un botón te da {n} SOL gratis (o usa {faucet}). Los cUSDC de prueba salen del faucet de la app.",
  "quick.3": "Firma **una vez** (jugador + sesión de 24 h + 100 cUSDC de prueba en la mesa). Después: abre un sobre y arma un duelo de 60 s, sin más ventanas de Phantom.",
  "hero.connect": "Conectar Phantom",
  "loading.account": "Leyendo tu cuenta…",
  "loading.player": "Cargando tu jugador desde el ER…",

  "tabs.collection": "Colección",
  "tabs.duel": "Duelo",
  "activity.title": "Actividad",
  "activity.forget": "olvidar sesión",
  "activity.forget.title": "Olvida la session key de este navegador",

  "log.signedOnce": "{label}: firmado una vez",
  "log.playerOnEr": "Jugador disponible en el ER en {s} s",
  "log.packVrf": "Callback VRF del sobre en {s} s",
  "log.packRefunded": "Sobre reembolsado",
  "log.botVrf": "Callback VRF del bot en {s} s: ¡empieza el duelo!",
  "log.duelCancelled": "Duelo cancelado y reembolsado",
  "log.duelSettled": "Duelo liquidado a mano",
  "log.airdrop": "Airdrop de {n} SOL de devnet en {s} s",
  "log.deposited": "{amount} cUSDC en la mesa",
  "log.cashedOut": "{amount} cUSDC de vuelta en tu wallet",
  "log.owedClaimed": "cUSDC adeudados cobrados",
  "log.duelExpired": "Duelo vencido anulado: el stake se puede cobrar",
  "log.sold": "Vendiste {card} por {amount} cUSDC",
  "err.noSession": "sin sesión",
  "err.duelNotRegistered": "El duelo no quedó registrado",
  "err.noSolHint": 'Te falta SOL en devnet: usa "Pedir 1 SOL de devnet" o {faucet}.',
  "err.airdropLimit": "límite de airdrops alcanzado, prueba en un rato",
  "err.timeout": "Tiempo agotado esperando {what}",
  "err.expired": "la firma venció antes de poder enviarla, inténtalo de nuevo",
  "err.expiredRetry": "La firma tardó demasiado y la transacción venció (en devnet el blockhash dura cerca de un minuto). No se cobró nada: Phantom te pedirá firmar de nuevo ({n}/{max}).",
  "wait.playerOnEr": "que el ER clone tu jugador",
  "wait.packVrf": "el callback VRF del sobre",
  "wait.botVrf": "el mazo del bot (VRF)",
  "wait.airdrop": "el airdrop",
  "wait.tableOnEr": "que el ER abra tu saldo en la mesa",
  "wait.cashOut": "que los cUSDC lleguen a tu wallet",
  "wait.walletOnEr": "la cuenta cUSDC de tu wallet en el ER",
  "wait.cashOutEr": "que los cUSDC salgan de la cuenta de juego",

  "tx.onboardNew": "Crear jugador + delegar + sesión",
  "tx.onboardDelegate": "Delegar + sesión",
  "tx.onboardSession": "Nueva sesión",
  "tx.openPack": "Abrir sobre",
  "tx.cancelPack": "Reembolsar sobre",
  "tx.startDuel": "Duelo vs bot ({stake} cUSDC)",
  "tx.cancelDuel": "Cancelar duelo sin VRF",
  "tx.settleDuel": "Liquidar duelo (manual)",
  "tx.sellCard": "Vender carta",
  "tx.faucetDeposit": "Pedir 100 cUSDC de prueba + depositar",
  "tx.deposit": "Depositar cUSDC en la mesa",
  "tx.withdraw": "Retirar cUSDC a la wallet",
  "tx.openWalletOnEr": "Abrir en el ER la cuenta cUSDC de tu wallet (solo el primer retiro)",
  "tx.cashOutEr": "Retirar {amount} cUSDC: cuenta de juego → tu wallet (ER)",
  "tx.claimOwed": "Cobrar cUSDC adeudados",
  "tx.expireDuel": "Anular duelo vencido",

  "onb.titleNew": "Entra a la arena",
  "onb.titleRenew": "Renueva tu sesión",
  "onb.subNew": "Phantom te pide una sola aprobación y firma todo ({n} transacciones en una ventana).",
  "onb.subNewOne": "Todo va en una sola transacción: firmas una vez y listo.",
  "onb.subRenew": "Tu sesión venció o es de otro navegador. Una firma y sigues jugando.",
  "onb.step1": "Crear tu jugador con 3 cartas iniciales (init_player)",
  "onb.step2": "Delegarlo al Ephemeral Rollup de MagicBlock para jugar en tiempo real (delegate_player)",
  "onb.step3": "Autorizar una session key por 24 h: no vuelves a firmar con Phantom",
  "onb.stepCash": "Pedir 100 cUSDC de prueba al faucet y ponerlos en tu cuenta de juego en la mesa (depósito eSPL al ER)",
  "onb.stepDeposit": "Poner en la mesa los {amount} cUSDC de tu wallet (depósito eSPL al ER)",
  "onb.noUsdc": "No hay cUSDC para depositar (faucet agotado): puedes entrar y depositar después.",
  "onb.waitingEr": "Esperando a que el ER clone tu jugador…",
  "onb.busy": "Firmando y confirmando…",
  "onb.signSession": "Firmar sesión",
  "onb.signEnter": "Firmar y entrar",
  "onb.balance":
    "Saldo en devnet: {sol} SOL. Si Phantom avisa que la transacción podría fallar, revisa que esté en Solana Devnet.",

  "funds.empty": "Tu wallet no tiene SOL en devnet",
  "funds.low": "Te falta SOL en devnet (tienes {sol})",
  "funds.why":
    "Candle Clash corre en **Solana devnet**: el SOL de mainnet no sirve aquí. Para entrar hacen falta unos {min} SOL de devnet (son gratis).",
  "funds.step1":
    "En Phantom: **Ajustes → Configuración de desarrollador → Modo testnet** activado y red **Solana Devnet**. Si Phantom muestra saldo y aquí sale 0, está en Mainnet.",
  "funds.step2": "Pide SOL de prueba:",
  "funds.airdrop": "Pedir 1 SOL de devnet",
  "funds.airdropBusy": "Pidiendo…",
  "funds.airdropFailed": "El airdrop falló ({reason}). Usa el faucet del paso 3.",
  "funds.step3": "Si el botón falla: abre {faucet}, elige Devnet y pega tu dirección {address}",
  "funds.copy": "copiar",
  "funds.copied": "copiada ✓",
  "funds.copyTitle": "Copiar dirección",
  "funds.auto": "El saldo se actualiza solo cada pocos segundos.",
  "cash.title": "Tus cUSDC",
  "cash.what": "cUSDC es un token de prueba de devnet: mecánica de token real, sin dinero real. Tu saldo en la mesa está en tu cuenta de juego, una cuenta de token que solo el programa de Candle Clash puede mover (nunca apruebas a ninguna clave), dentro del Ephemeral Rollup de MagicBlock: sobres, stakes y pagos la mueven al instante.",
  "cash.wallet": "Wallet (devnet)",
  "cash.table": "En la mesa (ER)",
  "cash.faucet": "Pedir 100 cUSDC de prueba",
  "cash.faucetWait": "Faucet de nuevo en {m}:{s}",
  "cash.faucetUsed": "Faucet usado ({n}/{n})",
  "cash.faucetLeft": "Te quedan {n} de {max} reclamos",
  "cash.deposit": "Depositar {amount}",
  "cash.cashOut": "Retirar {amount}",
  "cash.inTransit": "{amount} cUSDC van camino a tu wallet (un retiro anterior no terminó). Retirar los trae de vuelta.",
  "cash.duelLock": "Retira cuando termine el duelo.",
  "cash.owed": "El vault te debe {amount} cUSDC de un duelo que venció sin liquidarse.",
  "cash.claim": "Cobrar",
  "cash.busy": "Firmando…",
  "cash.notOpen": "Aún no hay saldo en la mesa",

  "col.title": "Colección",
  "col.sub": "{n}/{max} cartas · el poder multiplica el movimiento del precio en el duelo",
  "col.opening": "Abriendo… (VRF)",
  "col.open": "Abrir sobre · {price} cUSDC",
  "col.full": "Colección llena: vende una carta para hacer espacio",
  "col.poor": "No tienes suficientes cUSDC en la mesa",
  "col.pending": "Hay un sobre esperando el callback VRF ({s} s).",
  "col.refund": "Reembolsar {price} cUSDC",
  "col.refundLater": " Podrás reembolsarlo a los {s} s.",
  "col.revealTitle": "¡Sobre abierto!",
  "col.revealSub": "Rareza decidida por VRF de MagicBlock: 70 / 22 / 7 / 1 %",
  "col.revealAll": "Revelar todo",
  "col.toCollection": "A la colección",
  "col.sellMode": "Vender cartas",
  "col.sellDone": "Listo",
  "col.sellHint": "Elige una carta para venderla por cUSDC. Precios: {prices}.",
  "col.sellDuel": "No se pueden vender cartas durante un duelo.",
  "col.sellMin": "Conserva al menos {n} cartas para armar un mazo.",
  "col.sellBadge": "+{amount}",
  "col.sellConfirm": "¿Vender {card} por {amount} cUSDC? La carta se quema.",
  "col.sellYes": "Vender",
  "col.sellNo": "Cancelar",
  "col.selling": "Vendiendo…",

  "duel.title": "Armar duelo vs bot",
  "duel.sub":
    "Elige {n} cartas y apuesta si cada activo sube (LONG) o baja (SHORT) en los próximos 60 s. El bot recibe un mazo al azar (VRF).",
  "duel.slot": "Carta {n}",
  "duel.remove": "quitar",
  "duel.direction": "Dirección {asset}",
  "duel.stake": "Stake (cUSDC)",
  "duel.max": "máx",
  "duel.payout": "Si ganas cobras {win} · empate: reembolso · el vault cubre hasta {reserve}",
  "duel.errStake": "El stake debe estar entre {min} y {max} cUSDC",
  "duel.errChips": "No tienes tantos cUSDC en la mesa",
  "duel.errReserve": "El vault de la mesa no alcanza",
  "duel.busy": "Pidiendo mazo del bot (VRF)…",
  "duel.go": "¡A duelo!",
  "duel.yourCollection": "Tu colección",

  "live.shuffling": "Barajando el mazo del bot (VRF)… {s} s",
  "live.vrfCancel": "El VRF no llegó: cancelar y reembolsar",
  "live.settling": "Tiempo. Liquidando con el crank de MagicBlock…",
  "live.settleManual": "Liquidar manualmente",
  "live.expire": "Nadie liquidó este duelo a tiempo: anúlalo para recuperar tu stake",
  "live.you": "Tú",
  "live.bot": "Bot",
  "live.chips": "cUSDC",
  "live.stakeLine": "Stake {stake} cUSDC por lado · daño en puntos = movimiento en bps × dirección × poder",
  "live.estimate": " · marcador en vivo estimado con el oracle del ER",
  "live.void": "El duelo se anuló (liquidado fuera de plazo): se devolvieron los stakes.",
  "live.match": "✓ Coincide con el puntaje registrado on-chain. ",
  "live.mismatch": "⚠ No coincide con el puntaje on-chain. ",
  "live.finalFrom": "Precios finales leídos del log de la {tx}.",
  "live.settleTx": "transacción de liquidación",
  "live.missing": "No encontré la transacción de liquidación para mostrar los precios finales.",
  "live.searching": "Buscando los precios finales de la liquidación…",
  "live.newDuel": "Nuevo duelo",
  "live.th.card": "Carta",
  "live.th.dir": "Dir.",
  "live.th.start": "Inicio",
  "live.th.end": "Final",
  "live.th.move": "Mov.",
  "live.th.damage": "Daño",
  "live.total": "Total",
  "live.why.bothLostWin": "Los dos perdieron puntos, pero perdiste menos que el bot {pair}.",
  "live.why.bothLostLose": "Los dos perdieron puntos, pero el bot perdió menos que tú {pair}.",
  "live.why.bothLostTie": "Los dos perdieron exactamente lo mismo {pair}.",
  "live.why.noMove": "Ningún precio se movió lo suficiente: nadie hizo daño.",

  "card.power": "Poder",
  "rarity.0": "Común",
  "rarity.1": "Rara",
  "rarity.2": "Épica",
  "rarity.3": "Legendaria",
  "winner.0": "Empate",
  "winner.1": "Ganaste",
  "winner.2": "Ganó el bot",
  "winner.3": "Anulado (reembolso)",
};

const DICTS: Record<Lang, Record<Key, string>> = { en, es };

const stored = (): Lang => {
  try {
    return localStorage.getItem(STORAGE_KEY) === "es" ? "es" : "en";
  } catch {
    return "en";
  }
};

let current: Lang = stored();

export const getLang = () => current;

export function setLang(l: Lang) {
  current = l;
  try {
    localStorage.setItem(STORAGE_KEY, l);
  } catch {
    /* private mode: keep it for this visit */
  }
  if (typeof document !== "undefined") document.documentElement.lang = l;
}

/** Locale for numbers and dates: decimal point in English, comma in Spanish. */
export const numLocale = () => (current === "es" ? "es" : "en-US");

type Vars = Record<string, string | number | bigint>;

/** Plain-text translation with {var} interpolation. */
export function t(key: Key, vars: Vars = {}): string {
  return DICTS[current][key].replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/**
 * Rich translation: {var} may be any React node (a link, a button) and
 * **text** becomes <strong>.
 */
export function tr(key: Key, vars: Record<string, ReactNode> = {}): ReactNode {
  const parts = DICTS[current][key].split(/(\*\*[^*]+\*\*|\{\w+\})/g);
  return parts.map((p, i) => {
    if (p.startsWith("**") && p.endsWith("**")) return <strong key={i}>{p.slice(2, -2)}</strong>;
    const m = p.match(/^\{(\w+)\}$/);
    if (m && m[1] in vars) return <Fragment key={i}>{vars[m[1]]}</Fragment>;
    return <Fragment key={i}>{p}</Fragment>;
  });
}

export const rarityName = (r: number) => (r >= 0 && r <= 3 ? t(`rarity.${r}` as Key) : "?");
export const winnerText = (w: number) => (w >= 0 && w <= 3 ? t(`winner.${w}` as Key) : "?");

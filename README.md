# Puniscici

Party game in italiano da giocare con un solo telefono: a ogni turno si pescano una **Sfida** e uno **Snag** da fare insieme, e chi non ce la fa riceve una **Penitenza**.

**Gioca qui: [puniscici.mattts.it](https://puniscici.mattts.it/)**

Funziona su iPhone, Android e computer, senza account e senza passare da uno store. È un gioco per maggiorenni, e nessuno è mai obbligato a fare nulla.

<p>
  <img src="immagini/inizio.png" width="240" alt="Schermata iniziale con la scelta della modalità e i nomi dei giocatori">
  <img src="immagini/gioca.png" width="240" alt="Turno di gioco con una Sfida e uno Snag">
  <img src="immagini/penitenza.png" width="240" alt="Pannello per dare una penitenza a un altro giocatore">
</p>

## Come si gioca

1. **Pesca** una Sfida e uno Snag, e falli nello stesso momento.
2. **Ce la fai?** Prendi 1 punto.
3. **Non ce la fai o non vuoi?** Ti tocca una Penitenza.
4. **Rifiuti la Penitenza o salti il turno?** Perdi 1 punto, ma non scendi mai sotto zero.

Vince chi arriva per primo a 5 punti. Si può anche cambiare una carta che non piace (3 volte per turno), punire un altro giocatore durante il proprio turno e lasciare una penitenza in sospeso per dopo.

## Cosa si può fare

- Giocare da **2 a 25 giocatori**, aggiungendoli o togliendoli anche a partita iniziata.
- Scegliere tra due modalità: **Classica** e **+18**.
- Aggiungere le proprie carte, e modificare o escludere quelle del mazzo.
- Sfidare il tempo: appena si pescano le carte parte un timer da 30 secondi, che si può mettere in pausa.
- Chiudere il gioco e riprendere la partita dopo.

Da computer la classifica resta accanto alle carte e, quando i giocatori sono tanti, i nomi scorrono con la loro barra.

<img src="immagini/computer.png" width="740" alt="Il gioco da computer con 25 giocatori: carte a sinistra, classifica con barra di scorrimento a destra">

### Impostazioni

Si trovano nella pagina **Regole**.

| Impostazione | Scelte | All'inizio |
|---|---|---|
| Modalità | Classica, +18 | Classica |
| Punti per vincere | 3, 5, 10, senza fine | 5 |
| Cambi di carta per turno | 1, 3, 5, illimitati | 3 |
| Chi rifiuta una penitenza | va a zero, perde 1, niente | perde 1 |
| Chi salta il turno | va a zero, perde 1, niente | perde 1 |

Le ultime due sono indipendenti tra loro, e ogni modalità ricorda le proprie.

### Le carte

| Mazzo | Sfide | Snag | Penitenze | Attivo in |
|---|---:|---:|---:|---|
| Classico | 41 | 40 | 32 | Classica |
| Piccante | 13 | 10 | 11 | Classica e +18 |
| +18 | 26 | 16 | 20 | +18 |
| Brindisi | 20 | 16 | 20 | si attiva a mano |
| **Totale** | **100** | **82** | **83** | **265 carte** |

Ogni mazzo si accende e si spegne dalla pagina **Carte**.

## Installarlo sul telefono

- **iPhone:** apri il sito con Safari, poi **Condividi → Aggiungi alla schermata Home**.
- **Android:** apri il sito con Chrome, poi **menu ⋮ → Aggiungi a schermata Home** (o **Installa app**).

Dopo la prima apertura funziona anche senza internet, e si aggiorna da solo quando il telefono è connesso. Giocatori, punti e carte aggiunte restano salvati solo sul dispositivo.

## Per chi sviluppa

HTML, CSS e JavaScript senza librerie e senza compilazione. Per provarlo sul computer:

```sh
git clone https://github.com/mattiasiena/Puniscici.git
cd Puniscici
python3 -m http.server 8000
```

Poi apri <http://localhost:8000>.

| File | Contenuto |
|---|---|
| `index.html` | struttura della pagina |
| `app.js` | regole, schermate e salvataggio |
| `carte.js` | testi delle carte, divisi per mazzo |
| `style.css` | aspetto, da telefono e da computer |
| `sw.js` | copia per giocare senza internet |
| `manifest.webmanifest` | nome e icone dell'app installata |
| `android/` | progetto dell'app Android |
| `CNAME` | dominio del sito |

### Modificare le carte

I testi sono in `carte.js`: `s` per le Sfide, `t` per gli Snag, `c` per le Penitenze. **Le carte nuove vanno aggiunte in fondo al loro elenco.** Il gioco le riconosce dalla posizione: inserendole in mezzo, le modifiche salvate dai giocatori finirebbero sulle carte sbagliate.

### Pubblicare

GitHub Pages pubblica da solo ogni push su `main`. A ogni modifica va aumentato il numero in `sw.js` (`const C = 'puniscimi-…'`), così i telefoni scaricano la versione nuova. Possono passare circa 10 minuti prima di vederla.

### App Android

`android/compila.sh` crea l'APK partendo dagli stessi file del sito. Serve Ubuntu con i pacchetti elencati all'inizio dello script.

```sh
CHIAVE_PASS='la-tua-password' sh android/compila.sh
```

La chiave di firma `android/chiave.jks` non è nel repository, e non va mai pubblicata. Se manca, lo script ne crea una nuova. Conservala: senza la stessa chiave non si può aggiornare un'app già installata.

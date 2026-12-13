# Winamp Online — Web & Android App

⬇️Direct Download: https://github.com/mrrearm/Winamp/releases/download/Winamp/Winamp.apk

Player audio ispirato a Winamp 2.x Classic con 10 skin storiche, equalizzatore grafico a 10 bande, playlist `.M3U` con import/export, libreria locale persistente e visualizzatore audio.

**Un'idea di Ray D — [www.mrrearm.it](https://www.mrrearm.it)**

## Caratteristiche App Android
- **Area sicura di sistema**: non si sovrappone mai alla barra superiore (orario/batteria) né alla barra di navigazione inferiore.
- **Responsive mobile**: layout verticale con scorrimento bloccato solo in verticale (nessuno scroll orizzontale).
- **Audio in background e a schermo spento**: Foreground Media Service con WakeLock parziale e controlli nella schermata di blocco / area notifiche.
- **Permessi archiviazione & playlist**: caricamento di file audio e `.m3u` dal dispositivo e salvataggio diretto delle playlist `.m3u` esportate nella cartella `Download` del telefono.
- **Icona classica**: fulmine Winamp classico con supporto Adaptive Icon Android.

## Come ottenere l'APK su GitHub (automatico)
1. Crea un nuovo repository su GitHub e carica tutti i file di questa cartella sul branch `main`.
2. Apri la scheda **Actions** del repository su GitHub.
3. Attendi il completamento del workflow **Build Winamp Online Android APK** (puoi anche avviarlo manualmente con **Run workflow**).
4. Apri il run completato e scarica l'artefatto **WinampOnline-Android-APK** contenente `WinampOnline.apk`.
5. Installa `WinampOnline.apk` sul tuo smartphone Android.

## Sviluppo locale
```bash
npm install
npm run dev
```

## Build Web (Netlify)
```bash
npm run build
```
La cartella `dist/` è già configurata con `netlify.toml` e `_redirects`.

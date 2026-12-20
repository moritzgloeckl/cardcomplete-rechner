<img src="assets/logo.svg" width="56" height="56" alt="">

# Geld zurück: Fremdwährungsgebühren bei card complete

Ein kleiner Rechner, der aus Ihren card complete-Umsatznachrichten (PDF) zusammenzählt, wie viel Bearbeitungsentgelt card complete nach dem OGH-Urteil 5 Ob 191/24k refundieren sollte.

**Zum Rechner: https://moritzgloeckl.github.io/cardcomplete-rechner/**

Privates, nicht kommerzielles Projekt. Kein Angebot von card complete oder der Arbeiterkammer, alle Angaben ohne Gewähr, keine Rechtsberatung.

## Worum geht es?

card complete hat bei Kreditkartenzahlungen in Fremdwährung ein Bearbeitungsentgelt von 1,5 bzw. 1,65 % verrechnet, zusätzlich zum Wechselkursabschlag. Der OGH hat diese Klausel nach einer Verbandsklage der AK für unzulässig erklärt. Seit der Einigung zwischen AK und card complete bekommen Kundinnen und Kunden diese Entgelte auf Antrag zurück: bei Visa und Mastercard ab 1. August 2018, bei Diners Club ab 1. März 2015.

Die AK empfiehlt, die Spalte „Bearbeitungsentgelt“ auf den Umsatznachrichten zusammenzuzählen. Genau das macht der Rechner, nur schneller und ohne Tippfehler.

## Ihre Daten bleiben bei Ihnen

- Die PDFs werden mit [PDF.js](https://github.com/mozilla/pdf.js) direkt im Browser gelesen. Es wird nichts hochgeladen oder gespeichert.
- Die Seite ist eine einzige Datei ohne externe Skripte, Schriften oder Bilder. Eine Content Security Policy (`connect-src 'none'` u. a.) sperrt nach dem Laden jede Verbindung. Nachprüfen lässt sich das in den Entwicklertools des Browsers im Tab „Netzwerk“.
- Wer ganz sichergehen will: Seite laden, Flugmodus einschalten, dann die PDFs hineinziehen. Oder `index.html` herunterladen und lokal öffnen.
- PDF.js ist unverändert eingebunden (Version 3.11.174 aus dem npm-Paket `pdfjs-dist`). Die SHA-256-Prüfsummen lassen sich mit dem Paket vergleichen:
  - `build/pdf.min.js`: `5b5799e6f8c680663207ac5b42ee14eed2a406fa7af48f50c154f0c0b1566946`
  - `build/pdf.worker.min.js`: `feabdf309770ed24bba31a5467836cdc8cf639c705af27d52b585b041bb8527b`

## So wird gerechnet

Summe der Spalte „Bearbeitungsentgelt“ aller Umsätze in fremder Währung (nicht Euro), gebucht ab 1. August 2018 (Visa, Mastercard) bzw. 1. März 2015 (Diners Club).

Nicht mitgezählt werden, weil die Einigung sie nicht umfasst:

- Bearbeitungsentgelte auf Zahlungen in Euro bei Händlern außerhalb der EU (der Rechner zeigt sie aber gesondert an),
- die Behebungsgebühr bei Bargeldbehebungen (das Bearbeitungsentgelt darauf zählt schon),
- der Wechselkursabschlag und Zinsen.

Doppelte Dateien werden erkannt. Fehlende Monate meldet der Rechner, wobei er über die Auszugsnummer Monate ohne Buchungen von fehlenden Umsatznachrichten unterscheidet.

Quellen: [AK](https://www.arbeiterkammer.at/cardcomplete), [card complete](https://www.cardcomplete.com/rueckzahlungsersuchen/), [OGH 5 Ob 191/24k im RIS](https://www.ris.bka.gv.at/Dokument.wxe?Abfrage=Justiz&Dokumentnummer=JJT_20250625_OGH0002_0050OB00191_24K0000_000). Details und Zitate stehen auf der Seite selbst unter „Wie wird gerechnet?“.

Getestet mit Visa-Umsatznachrichten von 2018 bis 2025 (alte und neue Gestaltung). Mit Mastercard- und Diners-Club-Umsatznachrichten ist der Rechner noch nicht erprobt. Wenn etwas nicht stimmt, freue ich mich über ein [Issue](https://github.com/moritzgloeckl/cardcomplete-rechner/issues), bitte aber ohne echte Umsatzdaten.

## Entwicklung

`index.html` wird gebaut, bitte nicht direkt bearbeiten. Änderungen gehören nach `src/`, danach neu bauen.

```sh
npm install
npm run build                       # baut index.html aus src/
npm test                            # Unit-Tests mit erfundenen Beispieldaten
npm run check -- ~/Pfad/zu/PDFs     # rechnet eigene Umsatznachrichten auf der Kommandozeile nach
```

| Pfad | Inhalt |
| --- | --- |
| `src/core.js` | PDF-Text in Zeilen umwandeln, Umsatznachricht auslesen, Anspruch berechnen |
| `src/page.html` | Seite, Texte und Oberfläche |
| `scripts/build.js` | baut `index.html` mit PDF.js und `core.js` eingebettet |
| `scripts/check-statements.js` | Prüfung eigener PDFs auf der Kommandozeile |
| `test/` | Unit-Tests |
| `assets/` | Logo und Icons |
| `LICENSES/` | Lizenz von PDF.js |

Echte Umsatznachrichten gehören nicht ins Repository. Die `.gitignore` schließt `*.pdf` und `*.csv` aus.

## Lizenz

Der Rechner steht unter der [MIT-Lizenz](LICENSE). PDF.js © Mozilla Foundation, [Apache License 2.0](LICENSES/pdf.js-Apache-2.0.txt).

„card complete“, „Visa“, „Mastercard“ und „Diners Club“ sind Marken der jeweiligen Inhaber.

Made with ♥ in Vienna

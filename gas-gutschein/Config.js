/**
 * Gutschein-Generator – Einstellungen.
 *
 * Geheimes (Stripe-Key) steht NICHT hier, sondern in den Script Properties
 * (siehe README.md). Nichts davon ist ein Geheimnis: IDs, Texte, Zahlen.
 */
var GUTSCHEIN = {
  // Stripe: Konto acct_1UfINhQbZKk8eFMu „VitalOS“ (live, EUR)
  PAYMENT_LINK_ID: 'plink_1Ugs8LQbZKk8eFMu44Y9igdS', // https://buy.stripe.com/bJe6oJ6SjaTXc3sfgOg7e01
  PRODUKT_ID: 'prod_ViIMkFnmS0aXTe', // nur zur Dokumentation
  WAEHRUNG: 'eur',
  BETRAG_CENT: 43000, // 430 €; abweichende Beträge (Gutscheincode) werden nur im Log vermerkt
  LOOKBACK_TAGE: 14, // so weit zurück sucht der Lauf nach bezahlten Käufen
  MAX_SEITEN: 5, // Stripe-Seiten à 100 Sessions

  // Absender: Das Skript muss unter diesem Google-Konto laufen (Mail geht „von“ ihm).
  ABSENDER: 'nimmdaniel@gmail.com',
  ABSENDER_NAME: 'Daniel Nimmrichter',

  // Nummernschema (Wunsch Daniel): NICHT fortlaufend. TF- plus 6 Zeichen aus
  // 23456789ABCDEFGHJKMNPQRSTUVWXYZ (ohne 0/O/1/I/L), z. B. TF-7KQ4RX.
  NUMMER_PRAEFIX: 'TF-',
  NUMMER_ZEICHEN: 6,

  // Log-Sheet (Nummer, Stripe-Session, Käufer-Mail, Datum, Status, Gültig bis):
  // Eindeutigkeit + Doppelversand-Schutz. „Gültig bis“ bleibt leer, solange
  // GUELTIG_TAGE fehlt oder 0 ist.
  LOG_SHEET_NAME: 'Gutschein-Log',

  PRODUKT_NAME: 'THE FIRE 4x4 TRANSFORMATION BLUEPRINT – Basis',
  CUSTOM_FIELD_FUER: 'fuer', // Schlüssel der Stripe-Zusatzfelder am Payment Link
  CUSTOM_FIELD_VON: 'von',
};

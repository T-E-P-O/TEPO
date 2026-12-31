package it.unitn.tepo.ai;

import java.util.List;
import java.util.Locale;

// Testi mostrati all'utente: italiano semplice, niente gergo interno.
// Qualsiasi testo arrivato dal provider passa da qui prima dell'interfaccia;
// i termini tecnici restano solo nei log lato server.
public final class PlainText {

    private PlainText() {}

    public static String clean(String text) {
        if (text == null) return "";
        String out = text.strip()
                .replace("budgetCents", "budget")
                .replace("candidateOptionIds", "interventi candidati")
                .replace("excludedOptionIds", "interventi da escludere")
                .replace("missingInformation", "informazioni mancanti")
                .replace("maxNumber", "numero massimo di interventi")
                .replace("ENERGY_SAVING", "risparmio energetico")
                .replace("ECONOMIC_SAVING", "risparmio economico")
                .replace("CO2_REDUCTION", "riduzione della CO2")
                .replaceAll("(?i)testo non attendibile", "richiesta non valida")
                .replaceAll("(?i)\\boverride\\b", "modifica")
                .replaceAll("(?i)\\bfallback\\b", "ripiego")
                .replaceAll("(?i)\\bLLM\\b", "provider AI")
                .replaceAll("\\s+", " ")
                .strip();
        return out;
    }

    public static List<String> cleanAll(List<String> texts) {
        if (texts == null) return List.of();
        return texts.stream().map(PlainText::clean)
                .filter(t -> !t.isBlank())
                .distinct()
                .toList();
    }

    // Frasi che promettono un esito certo: mai accettate in una spiegazione.
    public static boolean promisesGuaranteedSaving(String text) {
        if (text == null) return false;
        String lower = text.toLowerCase(Locale.ITALIAN);
        return lower.contains("risparmio garantito")
                || lower.contains("risparmi garantiti")
                || lower.contains("garantiamo")
                || lower.contains("sicuramente risparmi")
                || lower.contains("risparmierai di sicuro")
                || lower.contains("guadagno garantito");
    }
}

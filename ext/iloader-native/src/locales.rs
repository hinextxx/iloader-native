//! Share the source catalogs with the app without parsing all of them at launch.
//! English stays in the UI as the fallback for missing translations.
macro_rules! catalogs {
    ($($lang:literal),* $(,)?) => {
        pub(super) fn catalog(language: &str) -> &'static str {
            match language {
                $($lang => include_str!(concat!("../../../src/locales/", $lang, ".json")),)*
                _ => "{}",
            }
        }

        #[cfg(test)]
        #[test]
        fn bundled_translations_cover_the_english_catalog() {
            let english = serde_json::from_str(include_str!("../../../src/locales/en.json")).unwrap();
            for language in [$($lang,)*] {
                let parsed: serde_json::Value = serde_json::from_str(catalog(language)).unwrap();
                check_translation(&english, &parsed, language);
            }
            assert_eq!(catalog("unsupported"), "{}");
        }
    };
}

catalogs!(
    "ar", "az", "ca", "cs_cz", "de", "de_ch", "el", "es", "fr", "ge", "hu", "hye_am", "hyw_am",
    "id", "it", "ja", "kh", "ko", "nl", "pl", "pt_br", "pt_pt", "ro", "ru", "sv", "th", "tr", "uk",
    "vi", "zh_cn", "zh_hk", "zh_tw"
);

#[cfg(test)]
fn check_translation(reference: &serde_json::Value, translated: &serde_json::Value, path: &str) {
    use serde_json::Value;
    fn variables(text: &str) -> std::collections::BTreeSet<&str> {
        text.split("{{")
            .skip(1)
            .map(|part| part.split_once("}}").expect("unclosed variable").0.trim())
            .collect()
    }
    match (reference, translated) {
        (Value::Object(keys), Value::Object(values)) => {
            for (key, original) in keys {
                let value = values
                    .get(key)
                    .unwrap_or_else(|| panic!("missing {path}.{key}"));
                check_translation(original, value, &format!("{path}.{key}"));
            }
        }
        (Value::String(original), Value::String(text)) => {
            assert!(!text.trim().is_empty() || original.is_empty(), "{path}");
            assert_eq!(variables(original), variables(text), "{path}");
        }
        (Value::Array(original), Value::Array(items)) => {
            // Different languages may combine or split troubleshooting steps.
            assert!(
                items
                    .iter()
                    .all(|s| s.as_str().is_some_and(|t| !t.trim().is_empty())),
                "{path}"
            );
            assert!(!items.is_empty() || original.is_empty(), "{path}");
            assert_eq!(
                variables(&reference.to_string()),
                variables(&translated.to_string()),
                "{path}"
            );
        }
        _ => panic!("wrong translation type for {path}"),
    }
}

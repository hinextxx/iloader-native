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
        fn bundled_translations_are_objects() {
            for language in [$($lang,)*] {
                let parsed: serde_json::Value = serde_json::from_str(catalog(language)).unwrap();
                assert!(parsed.as_object().is_some_and(|entries| !entries.is_empty()), "{language}");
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

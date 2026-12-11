package nl.inl.corpuswebsite.utils;

import java.util.Locale;
import java.util.Properties;

/** Environment overrides for the global properties supported by this version. */
public class GlobalConfig {
    private enum Key {
        BANNER_MESSAGE("bannerMessage"),
        BLS_URL_ON_SERVER("blsUrl"),
        BLS_URL_ON_CLIENT("blsUrlExternal"),
        CF_URL_ON_CLIENT("cfUrlExternal"),
        CORPUS_CONFIG_DIR("corporaInterfaceDataDir"),
        DEFAULT_CORPUS_CONFIG("corporaInterfaceDefault"),
        JSPATH("jspath"),
        CACHE("cache"),
        SHOW_DEBUG_CHECKBOX_ON_CLIENT("debugInfo");

        private final String property;
        Key(String property) { this.property = property; }
    }

    public static void applyEnvironment(Properties properties) {
        for (Key key : Key.values()) {
            String[] names = {
                key.name(), key.property, key.property.toUpperCase(Locale.ROOT),
                key.property.replaceAll("([a-z])([A-Z]+)", "$1_$2")
                    .replaceAll("[-\\.]", "_").toUpperCase(Locale.ROOT)
            };
            for (String name : names) {
                String value = System.getenv("BF_" + name);
                if (value != null) {
                    properties.setProperty(key.property, value);
                    break;
                }
            }
        }
    }
}

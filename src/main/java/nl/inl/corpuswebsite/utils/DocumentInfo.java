package nl.inl.corpuswebsite.utils;

import java.io.StringReader;
import java.util.HashMap;
import java.util.Map;
import java.util.Optional;

import javax.xml.XMLConstants;
import javax.xml.parsers.DocumentBuilderFactory;

import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.xml.sax.InputSource;
import org.xml.sax.helpers.DefaultHandler;

/** Document lengths indexed by annotated field, for both API versions. */
final class DocumentInfo {
    private final Map<String, Integer> tokenCounts = new HashMap<>();
    private final String mainField;

    DocumentInfo(String metadata, String mainField) {
        this.mainField = mainField;
        final Element docInfo;
        try {
            DocumentBuilderFactory factory = DocumentBuilderFactory.newDefaultInstance();
            factory.setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true);
            factory.setFeature("http://apache.org/xml/features/disallow-doctype-decl", true);
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_DTD, "");
            factory.setAttribute(XMLConstants.ACCESS_EXTERNAL_SCHEMA, "");
            var builder = factory.newDocumentBuilder();
            builder.setErrorHandler(new DefaultHandler());
            Element root = builder.parse(new InputSource(new StringReader(metadata))).getDocumentElement();
            docInfo = child(root, "docInfo");
            if (docInfo == null) throw new IllegalArgumentException("Missing docInfo");
        } catch (Exception e) {
            throw new IllegalArgumentException("Cannot decode document size", e);
        }

        Element counts = child(docInfo, "tokenCounts");
        if (counts != null) {
            for (Node node = counts.getFirstChild(); node != null; node = node.getNextSibling()) {
                if (!(node instanceof Element item)) continue;
                Element name = child(item, "fieldName");
                Element count = child(item, "tokens");
                if (count == null) count = child(item, "tokenCount");
                if (name != null && count != null) {
                    String value = count.getTextContent().trim();
                    if (!value.isEmpty() && !value.equals("null") && !value.equals("(null)"))
                        tokenCounts.put(name.getTextContent(), tokenCount(value));
                }
            }
        }
        Element legacyLength = child(docInfo, "lengthInTokens");
        if (legacyLength != null) tokenCounts.putIfAbsent(mainField, tokenCount(legacyLength.getTextContent().trim()));
    }

    int getLength(Optional<String> field) {
        String requestedField = field.orElse(mainField);
        Integer exact = tokenCounts.get(requestedField);
        if (exact != null) return exact;
        // BlackLab interprets a short name as a version of the main field.
        String base = mainField.split("__", 2)[0];
        Integer version = tokenCounts.get(base + "__" + requestedField);
        if (version != null) return version;
        Integer main = tokenCounts.get(mainField);
        if (main != null) return main;
        throw new IllegalArgumentException("Missing token count for document field: " + requestedField);
    }

    private static Element child(Element parent, String name) {
        for (Node node = parent.getFirstChild(); node != null; node = node.getNextSibling()) {
            if (node instanceof Element element && element.getTagName().equals(name)) return element;
        }
        return null;
    }

    private static int tokenCount(String value) {
        int count = Integer.parseInt(value);
        if (count < 0) throw new IllegalArgumentException("Negative document size");
        return count;
    }
}

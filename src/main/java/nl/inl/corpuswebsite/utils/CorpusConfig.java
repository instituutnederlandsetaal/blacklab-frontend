package nl.inl.corpuswebsite.utils;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Optional;
import java.util.Set;

import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;

import org.apache.commons.lang3.StringUtils;
import org.w3c.dom.Document;
import org.w3c.dom.Element;
import org.w3c.dom.Node;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

public class CorpusConfig {
    private final String jsonUnescaped;

    private final Document config;
    
    private final String corpusId;

    private final Optional<String> displayName;

    private final Optional<String> corpusDataFormat;
    private final List<String> spanNames;
    
    public CorpusConfig(String corpusId, Document config, String configAsJson, List<String> spanNames) {
        this.config = config;
        this.corpusId = corpusId;
        this.jsonUnescaped = configAsJson;
        this.spanNames = spanNames;
        this.displayName = parseDisplayName();
        this.corpusDataFormat = parseCorpusDataFormat();
    }

    public static Document fromXml(String xml) throws ParserConfigurationException, SAXException, IOException {
        return DocumentBuilderFactory.newInstance()
            .newDocumentBuilder()
            .parse(new InputSource(new ByteArrayInputStream(xml.getBytes(StandardCharsets.UTF_8))));
    }

    public String getJsonUnescaped() {
        return jsonUnescaped;
    }
    
    public String getCorpusId() {
    	return corpusId;
    }

    /**
     * @return the displayName for this corpus as configured in BlackLab-Server, may be null if not configured.
     */
    public Optional<String> getDisplayName() {
        return displayName;
    }

    /* TEI, FoLiA, etc */
    public Optional<String> getCorpusDataFormat() {
        return corpusDataFormat;
    }

    public List<String> getSpanNames() {
        return spanNames;
    }

    public static boolean hasXmlTags(Document config) {
        NodeList fieldsWithTags = config.getElementsByTagName("hasXmlTags");
        for (int i = 0; i < fieldsWithTags.getLength(); i++) {
            if (Boolean.parseBoolean(fieldsWithTags.item(i).getTextContent()))
                return true;
        }
        return false;
    }


    private Optional<String> parseDisplayName() {
        Element root = (Element) config.getElementsByTagName("blacklabResponse").item(0);
        NodeList l = root.getChildNodes();
        for (int i = 0; i < l.getLength(); ++i) {
            Node n = l.item(i);
            if (n.getNodeName().equals("displayName")) {
            	return Optional.of(n.getTextContent());
            }
        }
        return Optional.empty();
    }

    private Optional<String> parseCorpusDataFormat() {
        NodeList documentFormatTags = config.getElementsByTagName("documentFormat");
        return Optional.ofNullable(documentFormatTags.getLength() > 0 ? StringUtils.trimToNull(documentFormatTags.item(0).getTextContent()) : null);
    }
  
    /**
     * Extract annotation ids for which we require the full list of values to be known by the frontend.
     *
     * Word properties can have a "uiType" property that determines if the input field should have
     * autocompletion enabled, use a dropdown list, be a number range, etc.
     * For the "select" value (e.g. a dropdown list) we need to get the possible values for that field from blacklab.
     * The same applies to POS subannotations and the legacy starttag annotation.
     */
    public static Set<String> getAnnotationsWithRequiredValues(Document config) {
        Set<String> annotations = new HashSet<>();

        // We can't just retrieve the annotatedField/complexField entries directly, as there are two types of
        // elements named annotatedField, one for the annotationGroups and one for the annotations themselves
        Element fieldContainerElement = (Element) config.getElementsByTagName("complexFields").item(0);
        if (fieldContainerElement == null) {
            fieldContainerElement = (Element) config.getElementsByTagName("annotatedFields").item(0);
        }

        NodeList annotatedFieldElements = fieldContainerElement.getElementsByTagName("complexField");
        if (annotatedFieldElements.getLength() == 0) {
            annotatedFieldElements = fieldContainerElement.getElementsByTagName("annotatedField"); // since blacklab 2.0
        }
        for (int cfi = 0; cfi < annotatedFieldElements.getLength(); cfi++) {
            Element annotatedFieldElement = (Element) annotatedFieldElements.item(cfi);
            NodeList propertyElements = annotatedFieldElement.getElementsByTagName("property");
            if (propertyElements.getLength() == 0) {
                propertyElements = annotatedFieldElement.getElementsByTagName("annotation"); // since blacklab 2.0
            }
            for (int ip = 0; ip < propertyElements.getLength(); ++ip) {
                Node propertyNode = propertyElements.item(ip);
                if (!(propertyNode instanceof Element))
                    continue;

                Element propertyElement = (Element) propertyNode;
                String annotationName = propertyElement.getAttribute("name");
                // BlackLab 3 exposes starttag here. BlackLab 4 exposes spans via /relations.
                if ("starttag".equals(annotationName)) {
                    annotations.add(annotationName);
                    continue;
                }
                if (propertyElement.getElementsByTagName("isInternal").item(0).getTextContent().equalsIgnoreCase("true"))
                    continue;

                String configType = propertyElement.getElementsByTagName("uiType").getLength() == 1
                    ? propertyElement.getElementsByTagName("uiType").item(0).getTextContent()
                    : "";
                if ("select".equals(configType)) {
                    annotations.add(annotationName);
                } else if ("pos".equals(configType)) {
                    annotations.add(annotationName);
                    NodeList subAnnotations = propertyElement.getElementsByTagName("subannotation");
                    for (int i = 0; i < subAnnotations.getLength(); ++i) {
                        Element e = (Element) subAnnotations.item(i);
                        annotations.add(e.getTextContent());
                    }
                }
            }
        }

        return annotations;
    }
}

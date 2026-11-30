package nl.inl.corpuswebsite.utils;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.List;
import java.util.Optional;

import javax.xml.parsers.DocumentBuilderFactory;
import javax.xml.parsers.ParserConfigurationException;
import javax.xml.transform.stream.StreamSource;
import javax.xml.xpath.XPathExpressionException;
import javax.xml.xpath.XPathFactory;
import javax.xml.xpath.XPathFactoryConfigurationException;

import net.sf.saxon.dom.DocumentBuilderImpl;
import net.sf.saxon.s9api.*;
import org.w3c.dom.Document;
import org.w3c.dom.NodeList;
import org.xml.sax.InputSource;
import org.xml.sax.SAXException;

import net.sf.saxon.xpath.XPathFactoryImpl;

/** Represents BlackLab index metadata */
public class CorpusConfig {

    private final String jsonUnescaped;

    private final String corpusId;

    private final Optional<String> displayName;

    private final Optional<String> corpusDataFormat;

    private final String mainAnnotatedField;

    private final XdmNode metadata;

    private final String listValues;
    
    public CorpusConfig(String corpusId, String configAsXml, String configAsJson)
            throws SAXException, IOException, ParserConfigurationException, XPathExpressionException, SaxonApiException {
        Processor proc = XslTransformer.PROCESSOR;
        DocumentBuilder builder = proc.newDocumentBuilder();
        metadata = builder.build(new StreamSource(new ByteArrayInputStream(configAsXml.getBytes(StandardCharsets.UTF_8))));
        XPathCompiler xp = proc.newXPathCompiler();

        this.corpusId = corpusId;
        this.jsonUnescaped = configAsJson;
        this.displayName = xp.evaluate("/blacklabResponse/(displayName | custom/entry[key='displayName']/value)", metadata)
                .stream().findFirst().map(XdmItem::getStringValue).or(() -> Optional.of(corpusId));
        this.corpusDataFormat = xp.evaluate("//documentFormat", metadata).stream().findFirst().map(XdmItem::getStringValue);
        this.mainAnnotatedField = xp.evaluate("string(/blacklabResponse/mainAnnotatedField)", metadata).itemAt(0).getStringValue();

        // Request term lists for dropdowns and POS controls only.
        this.listValues = xp.evaluate("""
                let $legacy := //annotation[not(isInternal='true')],
                    $native := //annotations/entry[not(value/isInternal='true')]
                return string-join(distinct-values((
                    $legacy[uiType=('select', 'pos')]/@name,
                    $legacy[uiType='pos']/(subannotation | subannotations/subannotation),
                    $native[value/custom/entry[key='uiType']/value=('select', 'pos')]/key,
                    $native[value/custom/entry[key='uiType']/value='pos']/value/subannotations/subannotation
                )), ',')
                """, metadata).itemAt(0).getStringValue();
    }

    public String getCorpusId() {
    	return corpusId;
    }

    public String getJsonUnescaped() {
        return jsonUnescaped;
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

    public String getListValues() {
        return listValues;
    }

    public String getMainAnnotatedField() {
        return mainAnnotatedField;
    }

    XdmNode getMetadata() {
        return metadata;
    }
}

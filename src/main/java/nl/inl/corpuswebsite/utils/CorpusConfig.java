package nl.inl.corpuswebsite.utils;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.util.Optional;

import javax.xml.parsers.ParserConfigurationException;
import javax.xml.transform.stream.StreamSource;
import javax.xml.xpath.XPathExpressionException;
import net.sf.saxon.s9api.*;
import org.xml.sax.SAXException;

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

        /**
         * Extract annotation ids for which we require the full list of values to be known by the frontend.
         *
         * Word properties can have a "uiType" property that determines if the input field should have
         * autocompletion enabled, use a dropdown list, be a number range, etc.
         * For the "select" value (e.g. a dropdown list) we need to get the possible values for that field from blacklab.
         * Since they aren't contained in the initial json payload unless we specifically request them.
         *
         * Finds the fields marked with "select", and returns a comma-separated list of the field names.
         * We can then use that list to request the config again, with the field values.
         */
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

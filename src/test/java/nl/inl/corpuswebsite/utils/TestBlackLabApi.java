package nl.inl.corpuswebsite.utils;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.net.URI;
import java.nio.file.Path;
import java.util.Optional;
import java.util.Set;

import org.junit.Test;

import nl.inl.corpuswebsite.utils.BlackLabApi.Paths;
import nl.inl.corpuswebsite.utils.BlackLabApi.Version;

public class TestBlackLabApi {
    private static Paths paths(Version version) {
        return new Paths("http://localhost/bls", version, () -> new AuthRequest(null, null));
    }

    private static void assertRequest(AuthRequest request, String path, String... params) {
        URI uri = URI.create(request.getUrl());
        assertEquals("/bls/" + path, uri.getRawPath());
        assertEquals(Set.of(params), Set.of(uri.getQuery().split("&")));
    }

    @Test
    public void detectsVersionFromServerVersionEvenIfDefaultApiIsOlder() throws Exception {
        assertEquals(Version.V4, BlackLabApi.versionFromServerInfo("{\"blacklabVersion\":\"4.1.1\"}").getOrThrow());
        assertEquals(Version.V5, BlackLabApi.versionFromServerInfo("{\"blacklabVersion\":\"5.0.0\",\"apiVersion\":\"4.0\"}").getOrThrow());
        assertEquals(502, BlackLabApi.versionFromServerInfo("{}").getError().orElseThrow().getHttpStatusCode());
        assertEquals(502, BlackLabApi.versionFromServerInfo("[]").getError().orElseThrow().getHttpStatusCode());
    }

    @Test
    public void corpusEndpointsUseCorrectPathsAndParameters() throws Exception {
        String xml = """
                <blacklabResponse>
                  <annotation name="lemma"><uiType>select</uiType></annotation>
                  <annotation name="word"><uiType>text</uiType></annotation>
                </blacklabResponse>""";
        var v4 = paths(Version.V4);
        assertRequest(v4.corpusMetadataXml("books"), "books", "api=4", "outputformat=xml");
        assertRequest(v4.corpusMetadataJson("books", xml), "books", "api=4", "outputformat=json", "listvalues=lemma");
        assertRequest(v4.documentMetadata("books", "a/b c+"), "books/docs/a%2Fb%20c%2B", "api=4", "outputformat=xml");
        assertRequest(v4.documentContents("books", "a/b"), "books/docs/a%2Fb/contents", "api=4");
        assertRequest(v4.formatXslt("my/format"), "input-formats/my%2Fformat/xslt", "api=4");

        var v5 = paths(Version.V5);
        String nativeXml = """
                <blacklabResponse><annotatedFields><entry><value><annotations>
                  <entry><key>pos</key><value>
                    <custom><entry><key>uiType</key><value>pos</value></entry></custom>
                    <subannotations><subannotation>number</subannotation></subannotations>
                  </value></entry>
                  <entry><key>word</key><value><custom><entry><key>uiType</key><value>text</value></entry></custom></value></entry>
                  <entry><key>hidden</key><value>
                    <custom><entry><key>uiType</key><value>select</value></entry></custom><isInternal>true</isInternal>
                  </value></entry>
                </annotations></value></entry></annotatedFields></blacklabResponse>""";
        assertRequest(v5.corpusMetadataXml("books"), "corpora/books", "api=5", "outputformat=xml", "custom=true");
        assertRequest(v5.corpusMetadataJson("books", nativeXml), "corpora/books", "api=5", "outputformat=json", "custom=true", "listvalues=pos,number");
        assertRequest(v5.documentMetadata("books", "a/b c+"), "corpora/books/docs/a%2Fb%20c%2B", "api=5", "outputformat=xml");
        assertRequest(v5.documentContents("books", "a/b"), "corpora/books/docs/a%2Fb/contents", "api=5");
        assertRequest(v5.formatXslt("my/format"), "input-formats/my%2Fformat/xslt", "api=5");
    }

    @Test
    public void documentLengthsUseLegacyMainLengthAndNativePerFieldCounts() {
        var v4 = new DocumentInfo("""
                <blacklabResponse><docInfo><lengthInTokens>27</lengthInTokens></docInfo></blacklabResponse>""",
                "contents__de");
        assertEquals(27, v4.getLength(Optional.empty()));

        var v5 = new DocumentInfo("""
                <blacklabResponse><docInfo><tokenCounts>
                  <tokenCount><fieldName>alternate__nl</fieldName><tokens>5</tokens></tokenCount>
                  <tokenCount><fieldName>contents__nl</fieldName><tokens>22</tokens></tokenCount>
                  <tokenCount><fieldName>contents__de</fieldName><tokens>41</tokens></tokenCount>
                  <tokenCount><fieldName>contents__en</fieldName><tokens>(null)</tokens></tokenCount>
                </tokenCounts></docInfo></blacklabResponse>""", "contents__de");
        assertEquals(41, v5.getLength(Optional.empty()));
        assertEquals(22, v5.getLength(Optional.of("nl")));
        assertEquals(5, v5.getLength(Optional.of("alternate__nl")));
        assertEquals(41, v5.getLength(Optional.of("absent")));
    }

    @Test
    public void nativeDocumentMetadataUsesCorpusTitleLabelsGroupsAndMainField() throws Exception {
        String corpusXml = """
                <blacklabResponse>
                  <custom>
                    <entry><key>displayName</key><value>Books</value></entry>
                    <entry><key>titleField</key><value>heading</value></entry>
                    <entry><key>metadataFieldGroups</key><value>
                      <item>
                        <entry><key>name</key><value>General</value></entry>
                        <entry><key>fieldNamesInGroup</key><value><item>heading</item></value></entry>
                      </item>
                      <item>
                        <entry><key>name</key><value>Credits</value></entry>
                        <entry><key>addRemainingFields</key><value>true</value></entry>
                      </item>
                    </value></entry>
                  </custom>
                  <mainAnnotatedField>contents__nl</mainAnnotatedField>
                  <metadataFields>
                    <entry><key>author</key><value>
                      <custom><entry><key>displayName</key><value>Written by</value></entry></custom>
                    </value></entry>
                    <entry><key>heading</key><value/></entry>
                  </metadataFields>
                </blacklabResponse>""";
        var corpus = new CorpusConfig("books", corpusXml, "");
        assertEquals(Optional.of("Books"), corpus.getDisplayName());
        var transform = new XslTransformer(Path.of("src/main/resources/interface-default/meta.xsl").toFile());
        transform.addParameter("corpusMetadata", corpus.getMetadata());
        String html = transform.transform("""
                <blacklabResponse><docInfo>
                  <metadata>
                    <entry><key>heading</key><value><value>The best book</value></value></entry>
                    <entry><key>author</key><value><value>A. Author</value><value>B. Author</value></value></entry>
                  </metadata>
                  <tokenCounts>
                    <tokenCount><fieldName>contents__en</fieldName><tokens>21</tokens></tokenCount>
                    <tokenCount><fieldName>contents__nl</fieldName><tokens>42</tokens></tokenCount>
                  </tokenCounts>
                </docInfo></blacklabResponse>""");
        assertTrue(html.contains(">The best book<span"));
        assertTrue(html.contains("<b>General:</b>"));
        assertTrue(html.contains("<b>Credits:</b>"));
        assertTrue(html.indexOf(">heading</td>") < html.indexOf("<b>Credits:</b>"));
        assertTrue(html.indexOf(">Written by</td>") > html.indexOf("<b>Credits:</b>"));
        assertTrue(html.contains(">A. Author, B. Author</td>"));
        assertTrue(html.contains("id=\"docLengthTokens\">42</td>"));
    }
}

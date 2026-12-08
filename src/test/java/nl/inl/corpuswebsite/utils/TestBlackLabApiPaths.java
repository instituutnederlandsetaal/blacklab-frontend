package nl.inl.corpuswebsite.utils;

import static org.junit.Assert.assertEquals;

import java.net.URI;
import java.util.Set;

import org.junit.Test;

import nl.inl.corpuswebsite.utils.BlackLabApi.Paths;
import nl.inl.corpuswebsite.utils.BlackLabApi.Version;

public class TestBlackLabApiPaths {
	private static final String XML = """
			<blacklabResponse>
			  <versionInfo><timeModified>2025-02-21 22:00:09</timeModified></versionInfo>
			  <annotation name="lemma"><uiType>select</uiType></annotation>
			  <annotation name="word"><uiType>text</uiType></annotation>
			</blacklabResponse>""";

	private static Paths paths(Version version) {
		return new Paths("http://localhost/bls", version, () -> new AuthRequest(null, null));
	}

	private static void assertRequest(AuthRequest request, String path, String... params) {
		URI uri = URI.create(request.getUrl());
		assertEquals("/bls/" + path, uri.getRawPath());
		assertEquals(Set.of(params), Set.of(uri.getQuery().split("&")));
	}

	@Test
	public void preservesTheImplementationVersionWhenSelectingApiPaths() {
		var version = new BlackLabApi.ServerVersion("v4.4.2-SNAPSHOT");
		assertEquals("v4.4.2-SNAPSHOT", version.implementation());
		assertEquals(Version.V4, version.api());
		assertEquals(Version.V5, new BlackLabApi.ServerVersion("dev").api());
	}

	@Test
	public void corpusMetadataUsesVersionSpecificOptions() throws Exception {
		var v4 = paths(Version.V4);
		assertRequest(v4.corpusMetadataXml("books"), "books", "api=4", "outputformat=xml");
		assertRequest(v4.corpusMetadataJson("books", XML), "books", "api=4", "outputformat=json", "listvalues=lemma");

		var v5 = paths(Version.V5);
		assertRequest(v5.corpusMetadataXml("books"), "corpora/books", "api=5", "outputformat=xml", "custom=true");
		assertRequest(v5.corpusMetadataJson("books", XML), "corpora/books", "api=5", "outputformat=json", "custom=true", "listvalues=*");
	}

	@Test
	public void onlyCorpusEndpointsChangePrefix() {
		var v4 = paths(Version.V4);
		assertRequest(v4.documentMetadata("books", "a/b"), "books/docs/a%2Fb", "api=4", "outputformat=xml");
		assertRequest(v4.documentContents("books", "a/b"), "books/docs/a%2Fb/contents", "api=4");
		assertRequest(v4.formatXslt("my/format"), "input-formats/my%2Fformat/xslt", "api=4");

		var v5 = paths(Version.V5);
		assertRequest(v5.documentMetadata("books", "a/b"), "corpora/books/docs/a%2Fb", "api=5", "outputformat=xml");
		assertRequest(v5.documentContents("books", "a/b"), "corpora/books/docs/a%2Fb/contents", "api=5");
		assertRequest(v5.formatXslt("my/format"), "input-formats/my%2Fformat/xslt", "api=5");
	}
}

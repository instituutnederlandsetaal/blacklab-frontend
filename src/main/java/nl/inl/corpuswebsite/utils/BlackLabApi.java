package nl.inl.corpuswebsite.utils;

import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.logging.Logger;

import org.apache.commons.lang3.ArrayUtils;
import org.apache.commons.lang3.StringUtils;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;
import nl.inl.corpuswebsite.config.CorpusConfig;
import nl.inl.corpuswebsite.config.GlobalConfig;
import nl.inl.corpuswebsite.config.GlobalConfig.Keys;

/**
 * Request-scoped client for BlackLab, forwarding authentication from the servlet request.
 */
public class BlackLabApi {
	// Store version per URL, as it can change over time (globalConfig can be updated while the server is running)
	private static final Map<String, ServerVersion> detectedVersions = new ConcurrentHashMap<>();
	private static final ObjectMapper json = new ObjectMapper();
	
	// NOTE: not static! Each instance of BlackLabApi is tied to a specific server URL and request/response pair.
	private final String blsUrl;
	protected final HttpServletRequest request;
	protected final HttpServletResponse response;
	protected final GlobalConfig config;
	
	public BlackLabApi(HttpServletRequest clientRequest, HttpServletResponse clientResponse, GlobalConfig config) {
		this.request = clientRequest;
		this.response = clientResponse;
		this.config = config;
		this.blsUrl = config.get(Keys.BLS_URL_ON_SERVER);
	}

	private AuthRequest authRequest() {
		var req = new AuthRequest(request, response);

		readRequestParameter(request, config.get(Keys.AUTH_SOURCE_TYPE), config.get(Keys.AUTH_SOURCE_NAME))
				.ifPresent(auth -> setParameter(req, config.get(Keys.AUTH_TARGET_TYPE), config.get(Keys.AUTH_TARGET_NAME), auth));

		return req;
	}

	private Result<Paths, HttpException> paths() {
		return version().map(v -> new Paths(blsUrl, v.api(), this::authRequest));
	}

	/** Return the previously detected implementation version without contacting BlackLab. */
	public static String getDetectedVersion(String blsUrl) {
		ServerVersion detected = detectedVersions.get(blsUrl);
		return detected == null ? null : detected.implementation();
	}

	private Result<ServerVersion, HttpException> version() {
		String configured = config.get(Keys.BLACKLAB_VERSION);
		if (configured != null) return Result.success(new ServerVersion(configured));
		// NOTE: only successful version detections are stored in the cache; failed attempts will be retried on subsequent requests.
		return Result.attempt(HttpException.class, () -> detectedVersions.computeIfAbsent(blsUrl, url -> detectVersion(url).getOrThrow()))
				.mapError(HttpException::wrap);
	}

	private Result<ServerVersion, HttpException> detectVersion(String blsUrl) {
		return authRequest().url(blsUrl, "").query("outputformat", "json").request(true)
				.mapWithErrorHandling(json::readTree)
				.mapError(e -> e instanceof JsonProcessingException ? new HttpException(502, "Invalid JSON in BlackLab server info") : HttpException.wrap(e))
				.map(info -> StringUtils.trimToNull(info.path("blacklabVersion").asText("")))
				.orError(() -> new HttpException(502, "Missing blacklabVersion in BlackLab server info"))
				.map(ServerVersion::new);
	}

	public Result<String, HttpException> getDocumentMetadata(String corpus, String documentId) {
		return paths().flatMap(p -> p.documentMetadata(corpus, documentId).request(true));
	}

	public Result<CorpusConfig, Exception> getCorpusConfig(String corpus) {
		return paths().flatMap(p -> p.corpusMetadataXml(corpus).request(true)
				.flatMapWithErrorHandling(xml -> p.corpusMetadataJson(corpus, xml).request(true)
						.mapWithErrorHandling(body -> new CorpusConfig(corpus, xml, body))));
	}

	public Result<String, HttpException> getStylesheet(String formatName) {
		return paths().flatMap(p -> p.formatXslt(formatName).request(true));
	}

	public Result<String, HttpException> getDocumentContents(
			String corpus,
			String docId,
			Optional<String> field,
			Optional<String> searchfield,
			Optional<String> blacklabQuery,
			Optional<String> pattgapdata,
			Optional<Integer> pageStart,
			Optional<Integer> pageEnd) {
		return paths().flatMap(p -> p.documentContents(corpus, docId)
				.query("field", field)
				.query("searchfield", searchfield)
				.query("patt", blacklabQuery)
				.query("pattgapdata", pattgapdata)
				.query("wordstart", pageStart.map(Object::toString))
				.query("wordend", pageEnd.map(Object::toString))
				.query("escapexmlfragments", "false")
				.request(true));
	}

	enum Version {
		V4("4"), V5("5");

		private final String api;

		Version(String api) {
			this.api = api;
		}
	}

	record ServerVersion(String implementation, Version api) {
		ServerVersion(String implementation) {
			// Unknown releases use the latest supported API, as in the browser.
			this(implementation, implementation.matches("v?0*4(?:\\D.*)?") ? Version.V4 : Version.V5);
		}
	}

	/** Maps named paths to fresh authenticated requests, including version-specific query parameters. */
	record Paths(String serverUrl, Version version, Supplier<AuthRequest> newRequest) {
		private AuthRequest endpoint(String... path) {
			return newRequest.get().url(serverUrl, path).query("api", version.api);
		}

		private AuthRequest corpusEndpoint(String... path) {
			return endpoint(version == Version.V5 ? ArrayUtils.addFirst(path, "corpora") : path);
		}

		private AuthRequest corpusMetadata(String corpus) {
			AuthRequest req = corpusEndpoint(corpus);
			return version == Version.V5 ? req.query("custom", "true") : req;
		}

		AuthRequest corpusMetadataXml(String corpus) {
			return corpusMetadata(corpus).query("outputformat", "xml");
		}

		AuthRequest corpusMetadataJson(String corpus, String xml) throws Exception {
			// V4 does not accept a wildcard: enumerate the annotations requested by the UI.
			String values = version == Version.V4 ? new CorpusConfig(corpus, xml, "").getListValues() : "*";
			return corpusMetadata(corpus).query("outputformat", "json").query("listvalues", values);
		}

		AuthRequest documentMetadata(String corpus, String docId) {
			return corpusEndpoint(corpus, "docs", docId).query("outputformat", "xml");
		}

		AuthRequest documentContents(String corpus, String docId) {
			return corpusEndpoint(corpus, "docs", docId, "contents");
		}

		AuthRequest formatXslt(String format) {
			return endpoint("input-formats", format, "xslt");
		}
	}

	private static boolean warned = false;
	public static Optional<String> readRequestParameter(HttpServletRequest request, String type, String name) {
		return Optional
			.ofNullable(type)
			.filter(StringUtils::isNotBlank)
			.map(String::toLowerCase)
			.map(t -> {
				switch (t) {
					case "header": return request.getHeader(name);
					case "attribute": return (String) request.getAttribute(name);
					case "cookie": return Arrays.stream(request.getCookies()).filter(c -> c.getName().equals(name)).map(Cookie::getValue).findFirst().orElse(null);
					case "parameter": return request.getParameter(name);
					default: {
						if (!warned) {
							Logger.getLogger(BlackLabApi.class.getName()).warning("Unknown auth source type: " + t);
							warned = true;
						}
						return null;
					}
				}
			})
			.filter(StringUtils::isNotBlank);
	}

	private void setParameter(AuthRequest request, String type, String name, String value) {
		Optional.ofNullable(type)
			.filter(t -> name != null)
			.filter(t -> value != null)
			.map(String::toLowerCase)
			.ifPresent(t -> {
				switch (t) {
					case "header": request.header(name, value); break;
					case "cookie": request.cookie(name, value); break;
					case "parameter": request.query(name, value); break;
					default: {
						if (!warned) {
							Logger.getLogger(BlackLabApi.class.getName()).warning("Unknown auth target type: " + t);
							warned = true;
						}
					}
				}
			});
	}
}

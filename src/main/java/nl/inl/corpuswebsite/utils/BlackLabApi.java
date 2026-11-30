package nl.inl.corpuswebsite.utils;

import java.util.Arrays;
import java.util.Map;
import java.util.Optional;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import java.util.logging.Logger;

import org.apache.commons.lang3.ArrayUtils;

import com.google.gson.JsonParseException;
import com.google.gson.JsonParser;

import jakarta.servlet.http.Cookie;
import jakarta.servlet.http.HttpServletRequest;
import jakarta.servlet.http.HttpServletResponse;

import nl.inl.corpuswebsite.utils.GlobalConfig.Keys;

/** Request-scoped client that can forward authentication to BlackLab. */
public class BlackLabApi {
	private static final Map<String, Version> detectedVersions = new ConcurrentHashMap<>();

	private final HttpServletRequest request;
	private final HttpServletResponse response;
	private final GlobalConfig config;
	private final String serverUrl;
	
	public BlackLabApi(HttpServletRequest clientRequest, HttpServletResponse clientResponse, GlobalConfig config) {
		this.request = clientRequest;
		this.response = clientResponse;
		this.config = config;
		this.serverUrl = config.get(Keys.BLS_URL_ON_SERVER);
	}

	private AuthRequest authRequest() {
		var req = new AuthRequest(request, response);

		readRequestParameter(request, config.get(Keys.AUTH_SOURCE_TYPE), config.get(Keys.AUTH_SOURCE_NAME))
				.ifPresent(auth -> setParameter(req, config.get(Keys.AUTH_TARGET_TYPE), config.get(Keys.AUTH_TARGET_NAME), auth));

		return req;
	}

	/** Return the configured or previously detected API version without contacting BlackLab. */
	public static Optional<Integer> getKnownApiVersion(GlobalConfig config) {
		return knownVersion(config, config.get(Keys.BLS_URL_ON_SERVER)).map(v -> v.api);
	}

	private static Optional<Version> knownVersion(GlobalConfig config, String serverUrl) {
		return Optional.ofNullable(config.get(Keys.BLACKLAB_VERSION)).map(Version::forServer)
				.or(() -> Optional.ofNullable(detectedVersions.get(serverUrl)));
	}

	private Result<Paths, QueryException> paths() {
		Result<Version, QueryException> version = knownVersion(config, serverUrl).map(Result::<Version, QueryException>success)
				.orElseGet(() -> detectVersion().tap(v -> detectedVersions.putIfAbsent(serverUrl, v)));
		return version.map(v -> new Paths(serverUrl, v, this::authRequest));
	}

	private Result<Version, QueryException> detectVersion() {
		return authRequest().url(serverUrl, "").query("outputformat", "json").request(true)
				.flatMap(BlackLabApi::versionFromServerInfo);
	}

	static Result<Version, QueryException> versionFromServerInfo(String json) {
		try {
			var info = JsonParser.parseString(json).getAsJsonObject();
			var version = info.get("blacklabVersion");
			if (version != null && version.isJsonPrimitive() && version.getAsJsonPrimitive().isString()
					&& !version.getAsString().isBlank()) {
				return Result.success(Version.forServer(version.getAsString().trim()));
			}
			return Result.error(new QueryException(HttpServletResponse.SC_BAD_GATEWAY, "Missing blacklabVersion in BlackLab server info"));
		} catch (JsonParseException | IllegalStateException e) {
			return Result.error(new QueryException(HttpServletResponse.SC_BAD_GATEWAY, "Invalid JSON in BlackLab server info"));
		}
	}

	public Result<String, QueryException> getDocumentMetadata(String corpus, String documentId) {
		return paths().flatMap(p -> p.documentMetadata(corpus, documentId).request(true));
	}

	public Result<CorpusConfig, Exception> getCorpusConfig(String corpus) {
		return paths().flatMap(p -> p.corpusMetadataXml(corpus).request(true)
				.flatMapWithErrorHandling(xml -> p.corpusMetadataJson(corpus, xml).request(true)
						.mapWithErrorHandling(json -> new CorpusConfig(corpus, xml, json))));
	}

	public Result<String, QueryException> getStylesheet(String formatName) {
		return paths().flatMap(p -> p.formatXslt(formatName).request(true));
	}

	public Result<String, QueryException> getDocumentContents(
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
		V4(4), V5(5);

		private final int api;

		Version(int api) {
			this.api = api;
		}

		static Version forServer(String version) {
			return version.split("[.-]", 2)[0].equals("4") ? V4 : V5;
		}
	}

	record Paths(String serverUrl, Version version, Supplier<AuthRequest> newRequest) {
		private AuthRequest endpoint(String... path) {
			return newRequest.get().url(serverUrl, path).query("api", Integer.toString(version.api));
		}

		private AuthRequest corpusEndpoint(String... path) {
			return endpoint(version == Version.V5 ? ArrayUtils.addFirst(path, "corpora") : path);
		}

		private AuthRequest corpusMetadata(String corpus) {
			AuthRequest request = corpusEndpoint(corpus);
			return version == Version.V5 ? request.query("custom", "true") : request;
		}

		AuthRequest corpusMetadataXml(String corpus) {
			return corpusMetadata(corpus).query("outputformat", "xml");
		}

		AuthRequest corpusMetadataJson(String corpus, String xml) throws Exception {
			String values = new CorpusConfig(corpus, xml, "").getListValues();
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
			.filter(t -> name != null)
			.map(String::toLowerCase)
			.map(t -> {
				switch (t) {
					case "header": return request.getHeader(name);
					case "attribute": return (String) request.getAttribute(name);
					case "cookie": return Arrays.stream(ArrayUtils.nullToEmpty(request.getCookies(), Cookie[].class)).filter(c -> c.getName().equals(name)).map(Cookie::getValue).findFirst().orElse(null);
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
			.filter(s -> !s.isBlank());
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

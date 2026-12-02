package nl.inl.corpuswebsite.response;

import java.io.File;
import java.io.IOException;
import java.util.Locale;

import jakarta.servlet.http.HttpServletResponse;
import nl.inl.corpuswebsite.BaseResponse;
import nl.inl.corpuswebsite.utils.CorpusFileUtil;
import nl.inl.corpuswebsite.utils.ReturnToClientException;
import nl.inl.corpuswebsite.utils.StaticFileHandler;

public class CorporaDataResponse extends BaseResponse {

    public CorporaDataResponse() {
        super("data", false);
    }

    @Override
    protected void completeRequest() throws IOException {
        if (pathParameters.isEmpty() || !pathParameters.stream().allMatch(CorpusFileUtil::isPathSegment)) {
            throw new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND);
        }

        String path = "static/" + String.join("/", pathParameters);
        // Old installations may still have template sources in static/pages/.
        if (isInclude(path)) {
            throw new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND);
        }
        File file = servlet.getProjectFile(corpus, path)
                .orElseThrow(() -> new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND));
        
        // Check again, the non-inc file could be a symlink to an inc file
        if (isInclude(file.toPath().toRealPath().toString())) {
            throw new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND);
        }

        String mime = servlet.getServletContext().getMimeType(path);
        StaticFileHandler.serveFile(request, response, file, mime);
    }

    private static boolean isInclude(String path) {
        return path.toLowerCase(Locale.ROOT).endsWith(".inc");
    }
}

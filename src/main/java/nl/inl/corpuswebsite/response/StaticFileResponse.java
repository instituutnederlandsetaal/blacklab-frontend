package nl.inl.corpuswebsite.response;

import java.io.File;
import java.io.IOException;
import java.util.Locale;

import jakarta.servlet.http.HttpServletResponse;
import nl.inl.corpuswebsite.BaseResponse;
import nl.inl.corpuswebsite.http.FileHttpResource;
import nl.inl.corpuswebsite.http.HttpResourceResponder;
import nl.inl.corpuswebsite.http.HttpResourceType;
import nl.inl.corpuswebsite.utils.CorpusFileUtil;
import nl.inl.corpuswebsite.utils.ReturnToClientException;

public class StaticFileResponse extends BaseResponse {

    public StaticFileResponse() {
        super("data", false);
    }

    @Override
    protected void completeRequest() throws IOException {
        if (pathParameters.isEmpty() || !pathParameters.stream().allMatch(CorpusFileUtil::isPathSegment)) {
            throw new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND, "File not found");
        }

        String path = "static/" + String.join("/", pathParameters);
        // Old installations may still have template sources in static/pages/.
        if (isInclude(path)) {
            throw new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND, "File not found");
        }
        File file = servlet.getProjectFile(corpus, path)
                .orElseThrow(() -> new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND, "File not found"));

        // Check again, the non-inc file could be a symlink to an inc file
        if (isInclude(file.toPath().toRealPath().toString())) {
            throw new ReturnToClientException(HttpServletResponse.SC_NOT_FOUND, "File not found");
        }

        String mime = servlet.getServletContext().getMimeType(path);
        FileHttpResource resource = FileHttpResource.fromFile(file, HttpResourceType.ASSET);
        HttpResourceResponder.serve(request, response, resource, mime);
    }

    private static boolean isInclude(String path) {
        return path.toLowerCase(Locale.ROOT).endsWith(".inc");
    }
}

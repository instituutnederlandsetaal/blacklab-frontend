<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="3.0" xmlns:xsl="http://www.w3.org/1999/XSL/Transform" xmlns:xs="http://www.w3.org/2001/XMLSchema">
	<xsl:output encoding="utf-8" method="html" omit-xml-declaration="yes" />
	<xsl:param name="corpusMetadata" as="document-node()?" select="()"/>
	<xsl:variable name="corpus" select="$corpusMetadata/blacklabResponse"/>
	<xsl:variable name="response" select="/blacklabResponse"/>
	<xsl:variable name="doc" select="$response/docInfo"/>
	<xsl:param name="blacklabV5" as="xs:boolean" select="false()"/>
	
	<!-- ignore illegal HTML characters (prevent breaking output entirely when a single character is somehow broken) -->
	<xsl:template match="text()">
		<xsl:value-of select="replace(., '[&#x007F;-&#x009F;]', ' ')"/>
	</xsl:template>
	
	<xsl:template match="error">
		<h1>Error</h1>
		<xsl:value-of select="message" />
		(Error code:
		<xsl:value-of select="code" />
		)
	</xsl:template>
	
	<xsl:template match="/" >
		<xsl:apply-templates select="/blacklabResponse/docInfo"/>
	</xsl:template>
	
	<xsl:template match="docInfo">
		<xsl:variable name="titleField" select="($corpus/custom/entry[key='titleField']/value[normalize-space()], 'title')[1]"/>
		<h2 id="meta-title" style="word-break:break-all;">
			<xsl:choose>
				<xsl:when test="$blacklabV5">
					<xsl:value-of select="metadata/entry[key=$titleField]/value/value/string()" separator=", "/>
				</xsl:when>
				<xsl:otherwise>
					<xsl:value-of select="*[name()=$response/docFields/titleField]" />
				</xsl:otherwise>
			</xsl:choose>
			<span id="parallel-version"></span>
		</h2>
		
		<table class="table-striped">
			<tbody>
				<xsl:variable name="groups" select="if ($blacklabV5)
					then $corpus/custom/entry[key='metadataFieldGroups']/value/item
					else $response/metadataFieldGroups/metadataFieldGroup"/>
				<xsl:variable name="grouped" select="$groups/entry[key='fieldNamesInGroup']/value/item"/>
				<xsl:variable name="restGroup" select="$groups[entry[key='addRemainingFields']/value='true'][1]"/>

				<xsl:choose>
					<xsl:when test="$groups">
						<xsl:for-each select="$groups">
							<xsl:variable name="fields" select="if ($blacklabV5)
								then entry[key='fieldNamesInGroup']/value/item/string() else fields/field/string()"/>
							<tr><td colspan="2"><b><xsl:value-of select="if ($blacklabV5) then entry[key='name']/value else name"/>:</b></td></tr>
							<xsl:for-each select="$fields">
								<xsl:call-template name="field"><xsl:with-param name="fieldName" select="."/></xsl:call-template>
							</xsl:for-each>
							<xsl:if test=". is $restGroup">
								<xsl:for-each select="$corpus/metadataFields/entry/key[not(. = $grouped)]">
									<xsl:sort select="lower-case(.)"/>
									<xsl:call-template name="field"><xsl:with-param name="fieldName" select="string(.)"/></xsl:call-template>
								</xsl:for-each>
							</xsl:if>
						</xsl:for-each>
					</xsl:when>
					<xsl:otherwise>
						<xsl:variable name="fieldNames" select="if ($blacklabV5)
							then metadata/entry/key[. != 'fromInputFile']/string()
							else *[not(name() = ('mayView', 'fromInputFile', 'lengthInTokens', 'tokenCounts'))]/local-name()"/>
						<xsl:for-each select="$fieldNames">
							<xsl:call-template name="field">
								<xsl:with-param name="fieldName" select="."/>
							</xsl:call-template>
						</xsl:for-each>
					</xsl:otherwise>
				</xsl:choose>
				<tr><td>Document length (tokens)</td><td id="docLengthTokens"><xsl:value-of select="(lengthInTokens, tokenCounts/tokenCount[fieldName=$corpus/mainAnnotatedField]/tokens)[. castable as xs:integer][1]"/></td></tr>
			</tbody>
		</table>
	</xsl:template>
	
	
	<xsl:template name="field">
		<xsl:param name="fieldName" as="xs:string"/>
		<xsl:variable name="fieldValue" select="if ($blacklabV5)
			then $doc/metadata/entry[key=$fieldName]/value/value/string()
			else $doc/*[local-name()=$fieldName]/value/string()"/>
		<xsl:variable name="displayName" select="(
			$corpus/metadataFields/entry[key=$fieldName]/value/custom/entry[key='displayName']/value[normalize-space()],
			$response/metadataFieldDisplayNames/*[name()=$fieldName][normalize-space()],
			$fieldName
		)[1]"/>
		
		<tr><td style="padding-left: 0.5em"><xsl:value-of select="$displayName" /></td><td><xsl:value-of select="$fieldValue" separator=", "/></td></tr>
	</xsl:template>
</xsl:stylesheet>

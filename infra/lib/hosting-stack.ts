import * as cdk from "aws-cdk-lib";
import * as s3 from "aws-cdk-lib/aws-s3";
import * as cloudfront from "aws-cdk-lib/aws-cloudfront";
import * as origins from "aws-cdk-lib/aws-cloudfront-origins";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as targets from "aws-cdk-lib/aws-route53-targets";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import { Construct } from "constructs";
import { WafWebAcl } from "./waf-acl";

export interface HostingStackProps extends cdk.StackProps {
  api: apigateway.RestApi;
  /** Glean backend hostname, e.g. "your-instance-be.glean.com" */
  gleanBackendHost: string;
  /** Glean app domain for WebSDK/browser calls, e.g. "app.glean.com" */
  gleanAppDomain?: string;
  /** Custom domain name, e.g. "sites.yourdomain.com". Omit for CloudFront default domain. */
  domainName?: string;
  /** Route53 Hosted Zone ID for the parent domain (e.g. yourdomain.com). Required when domainName is set. */
  hostedZoneId?: string;
  /** Parent zone name, e.g. "yourdomain.com". Required when domainName is set. */
  zoneName?: string;
}

export class HostingStack extends cdk.Stack {
  readonly distribution: cloudfront.Distribution;
  readonly siteBucket: s3.Bucket;

  constructor(scope: Construct, id: string, props: HostingStackProps) {
    super(scope, id, props);

    const { api, gleanBackendHost, gleanAppDomain = "app.glean.com", domainName, hostedZoneId, zoneName } = props;

    // ──────────────────────────────────────────────
    // S3 bucket for SPA assets (private, OAI-only access)
    // ──────────────────────────────────────────────

    this.siteBucket = new s3.Bucket(this, "SiteBucket", {
      bucketName: `glean-sites-${this.account}-${this.region}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
    });

    // ──────────────────────────────────────────────
    // S3 bucket for CloudFront access logs
    // ──────────────────────────────────────────────

    const accessLogsBucket = new s3.Bucket(this, "AccessLogsBucket", {
      bucketName: `glean-sites-cf-logs-${this.account}-${this.region}`,
      blockPublicAccess: s3.BlockPublicAccess.BLOCK_ALL,
      encryption: s3.BucketEncryption.S3_MANAGED,
      objectOwnership: s3.ObjectOwnership.BUCKET_OWNER_PREFERRED,
      lifecycleRules: [
        { expiration: cdk.Duration.days(90), id: "expire-after-90-days" },
      ],
      removalPolicy: cdk.RemovalPolicy.RETAIN,
      autoDeleteObjects: false,
    });

    // ──────────────────────────────────────────────
    // ACM certificate + Route53 (when custom domain provided)
    // ──────────────────────────────────────────────

    let certificate: acm.ICertificate | undefined;
    let hostedZone: route53.IHostedZone | undefined;

    if (domainName && hostedZoneId && zoneName) {
      hostedZone = route53.HostedZone.fromHostedZoneAttributes(
        this,
        "HostedZone",
        { hostedZoneId, zoneName },
      );

      certificate = new acm.Certificate(this, "Certificate", {
        domainName,
        validation: acm.CertificateValidation.fromDns(hostedZone),
      });
    }

    // ──────────────────────────────────────────────
    // Origins
    // ──────────────────────────────────────────────

    const s3Origin = origins.S3BucketOrigin.withOriginAccessControl(
      this.siteBucket
    );

    // API Gateway origin: strip the stage name path since API GW auto-prepends it
    const apiDomainName = `${api.restApiId}.execute-api.${this.region}.amazonaws.com`;
    const apiOrigin = new origins.HttpOrigin(apiDomainName, {
      originPath: "/prod",
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
    });

    // Glean backend origin for CORS proxy (chat, search — not agents).
    // Account-level quota "Response timeout per origin" is 120s (increase to 300s pending).
    // Glean Chat API responses take 28-60s; under load they can exceed 60s.
    const gleanOrigin = new origins.HttpOrigin(gleanBackendHost, {
      protocolPolicy: cloudfront.OriginProtocolPolicy.HTTPS_ONLY,
      readTimeout: cdk.Duration.seconds(120),
    });

    // ──────────────────────────────────────────────
    // CloudFront Function: strip /glean-api prefix
    // ──────────────────────────────────────────────

    const stripGleanPrefix = new cloudfront.Function(
      this,
      "StripGleanApiPrefix",
      {
        functionName: "GleanSites-StripGleanApiPrefix",
        code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  request.uri = request.uri.replace(/^\\/glean-api/, '');
  return request;
}
`),
      }
    );

    // ──────────────────────────────────────────────
    // CloudFront Function: strip /api prefix
    // ──────────────────────────────────────────────

    const stripApiPrefix = new cloudfront.Function(this, "StripApiPrefix", {
      functionName: "GleanSites-StripApiPrefix",
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var request = event.request;
  request.uri = request.uri.replace(/^\\/api/, '/api');
  return request;
}
`),
    });

    // ──────────────────────────────────────────────
    // CloudFront Function: SPA fallback
    // Rewrites non-asset paths to /index.html so S3 always serves the SPA shell.
    // This replaces distribution-level errorResponses (which also caught API 403/404s).
    // ──────────────────────────────────────────────

    const spaFallback = new cloudfront.Function(this, "SpaFallback", {
      functionName: "GleanSites-SpaFallback",
      code: cloudfront.FunctionCode.fromInline(`
function handler(event) {
  var uri = event.request.uri;
  if (uri === '/' || uri.indexOf('.') > -1) return event.request;
  event.request.uri = '/index.html';
  return event.request;
}
`),
    });

    // ──────────────────────────────────────────────
    // Security response headers
    // ──────────────────────────────────────────────

    // CSP domain lists — Glean backend, API subdomain, Google Fonts
    const connectSrc = [
      "'self'",
      `https://${gleanBackendHost}`,
      `https://${gleanAppDomain}`,
      ...(domainName ? [`https://api.${domainName}`] : []),
    ].join(" ");

    const responseHeadersPolicy = new cloudfront.ResponseHeadersPolicy(
      this,
      "SecurityHeaders",
      {
        responseHeadersPolicyName: "GleanSites-SecurityHeaders",
        securityHeadersBehavior: {
          strictTransportSecurity: {
            accessControlMaxAge: cdk.Duration.days(365),
            includeSubdomains: true,
            override: true,
          },
          contentTypeOptions: { override: true },
          frameOptions: {
            frameOption: cloudfront.HeadersFrameOption.DENY,
            override: true,
          },
          referrerPolicy: {
            referrerPolicy: cloudfront.HeadersReferrerPolicy.STRICT_ORIGIN_WHEN_CROSS_ORIGIN,
            override: true,
          },
          xssProtection: { protection: true, modeBlock: true, override: true },
          contentSecurityPolicy: {
            contentSecurityPolicy: [
              "default-src 'self'",
              "script-src 'self'",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              `connect-src ${connectSrc}`,
              "img-src 'self' data: https:",
              "font-src 'self' https://fonts.gstatic.com",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
            override: true,
          },
        },
      },
    );

    // ──────────────────────────────────────────────
    // WAF — CLOUDFRONT web ACL (must be us-east-1, which we are)
    // ──────────────────────────────────────────────

    const cfWaf = new WafWebAcl(this, "CfWaf", {
      scope: "CLOUDFRONT",
      aclName: "GleanSites-CF-WAF",
      rateLimitPerIp: 2000,
    });

    // ──────────────────────────────────────────────
    // CloudFront Distribution — 3 behaviors
    // ──────────────────────────────────────────────

    this.distribution = new cloudfront.Distribution(this, "Distribution", {
      comment: "Glean Sites",
      defaultRootObject: "index.html",
      enableLogging: true,
      logBucket: accessLogsBucket,
      logFilePrefix: "cf-access/",
      webAclId: cfWaf.webAcl.attrArn,

      ...(domainName && certificate
        ? { domainNames: [domainName], certificate }
        : {}),

      // Behavior 1 (default): S3 SPA assets
      defaultBehavior: {
        origin: s3Origin,
        viewerProtocolPolicy:
          cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
        cachePolicy: cloudfront.CachePolicy.CACHING_OPTIMIZED,
        responseHeadersPolicy,
        functionAssociations: [
          {
            function: spaFallback,
            eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
          },
        ],
      },

      additionalBehaviors: {
        // Behavior 2: API Gateway — /api/*
        "/api/*": {
          origin: apiOrigin,
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy:
            cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: [
            {
              function: stripApiPrefix,
              eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
            },
          ],
        },

        // Behavior 3: Glean API proxy — /glean-api/*
        "/glean-api/*": {
          origin: gleanOrigin,
          viewerProtocolPolicy:
            cloudfront.ViewerProtocolPolicy.REDIRECT_TO_HTTPS,
          allowedMethods: cloudfront.AllowedMethods.ALLOW_ALL,
          cachePolicy: cloudfront.CachePolicy.CACHING_DISABLED,
          originRequestPolicy:
            cloudfront.OriginRequestPolicy.ALL_VIEWER_EXCEPT_HOST_HEADER,
          functionAssociations: [
            {
              function: stripGleanPrefix,
              eventType: cloudfront.FunctionEventType.VIEWER_REQUEST,
            },
          ],
        },
      },

      // SPA routing is handled by the SpaFallback CloudFront Function on the
      // default behavior (viewer-request). This avoids distribution-level
      // errorResponses, which would also swallow API Gateway 403/404 errors.
    });

    // ──────────────────────────────────────────────
    // Route53 A record alias → CloudFront
    // ──────────────────────────────────────────────

    if (domainName && hostedZone) {
      new route53.ARecord(this, "AliasRecord", {
        zone: hostedZone,
        recordName: domainName,
        target: route53.RecordTarget.fromAlias(
          new targets.CloudFrontTarget(this.distribution),
        ),
      });
    }

    // ──────────────────────────────────────────────
    // Outputs
    // ──────────────────────────────────────────────

    new cdk.CfnOutput(this, "DistributionId", {
      value: this.distribution.distributionId,
      description: "CloudFront Distribution ID (for invalidations)",
    });

    new cdk.CfnOutput(this, "DistributionUrl", {
      value: domainName
        ? `https://${domainName}`
        : `https://${this.distribution.distributionDomainName}`,
      description: "Production app URL",
    });

    new cdk.CfnOutput(this, "BucketName", {
      value: this.siteBucket.bucketName,
      description: "S3 bucket for SPA assets (target for s3 sync)",
    });

  }
}

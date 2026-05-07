import * as cdk from "aws-cdk-lib";
import * as acm from "aws-cdk-lib/aws-certificatemanager";
import * as apigateway from "aws-cdk-lib/aws-apigateway";
import * as cloudwatch from "aws-cdk-lib/aws-cloudwatch";
import * as cloudwatchActions from "aws-cdk-lib/aws-cloudwatch-actions";
import * as dynamodb from "aws-cdk-lib/aws-dynamodb";
import * as route53 from "aws-cdk-lib/aws-route53";
import * as route53targets from "aws-cdk-lib/aws-route53-targets";
import * as sns from "aws-cdk-lib/aws-sns";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import * as path from "path";
import { NodejsFunction } from "aws-cdk-lib/aws-lambda-nodejs";
import { Runtime } from "aws-cdk-lib/aws-lambda";
import { Construct } from "constructs";
import { WafWebAcl } from "./waf-acl";

export interface ApiStackProps extends cdk.StackProps {
  sitesTable: dynamodb.ITable;
  userDataTable: dynamodb.ITable;
  eventsTable: dynamodb.ITable;
  configTable: dynamodb.ITable;
  /** Allowed CORS origin (e.g. "https://sites.yourdomain.com"). Required in production. */
  allowedOrigin?: string;
  /** Glean backend hostname, e.g. "your-instance-be.glean.com". Required for agent proxy. */
  gleanBackendHost?: string;
  /** Glean instance name, e.g. "your-instance". Used for JWT issuer validation. */
  gleanInstance?: string;
  /** Comma-separated admin emails. Seed value for DynamoDB config. */
  adminEmails?: string;
  /** Glean OAuth client ID. Injected into the token proxy Lambda for request validation. */
  oauthClientId?: string;
  /** Glean OAuth client secret (confidential static client). Injected into the token proxy Lambda only. */
  oauthClientSecret?: string;
  /** Custom domain for direct APIGW access (bypasses CloudFront), e.g. "api.sites.yourdomain.com". */
  apiDomainName?: string;
  /** Route53 Hosted Zone ID (e.g. yourdomain.com zone). Required when apiDomainName is set. */
  hostedZoneId?: string;
  /** Parent zone name, e.g. "yourdomain.com". Required when apiDomainName is set. */
  zoneName?: string;
}

export class ApiStack extends cdk.Stack {
  readonly api: apigateway.RestApi;

  constructor(scope: Construct, id: string, props: ApiStackProps) {
    super(scope, id, props);

    const {
      sitesTable, userDataTable, eventsTable, configTable,
      allowedOrigin, gleanBackendHost, gleanInstance, adminEmails,
      oauthClientId, oauthClientSecret, apiDomainName, hostedZoneId, zoneName,
    } = props;

    // ──────────────────────────────────────────────
    // API Gateway REST API
    // ──────────────────────────────────────────────

    this.api = new apigateway.RestApi(this, "Api", {
      restApiName: "GleanSites",
      description: "Glean Sites backend API",
      deployOptions: {
        stageName: "prod",
        throttlingRateLimit: 100,
        throttlingBurstLimit: 200,
      },
      defaultCorsPreflightOptions: {
        allowOrigins: allowedOrigin
          ? [allowedOrigin]
          : ["http://localhost:5173", "http://localhost:9090"],
        allowMethods: apigateway.Cors.ALL_METHODS,
        allowHeaders: [
          "Content-Type",
          "Authorization",
          "X-Amz-Date",
          "X-Api-Key",
        ],
      },
    });

    // ──────────────────────────────────────────────
    // Gateway Responses — add CORS headers to authorizer 401/403
    // ──────────────────────────────────────────────

    if (!allowedOrigin) {
      cdk.Annotations.of(this).addWarningV2(
        "GleanSites:CorsWildcard",
        "allowedOrigin is not set — CORS will fall back to localhost origins only. Set allowedOrigin for production deployments.",
      );
    }

    const gatewayResponseHeaders: Record<string, string> = {
      "method.response.header.Access-Control-Allow-Origin": allowedOrigin
        ? `'${allowedOrigin}'`
        : "'http://localhost:5173'",
      "method.response.header.Access-Control-Allow-Headers":
        "'Content-Type,Authorization'",
    };

    this.api.addGatewayResponse("Unauthorized", {
      type: apigateway.ResponseType.UNAUTHORIZED,
      responseHeaders: gatewayResponseHeaders,
    });

    this.api.addGatewayResponse("AccessDenied", {
      type: apigateway.ResponseType.ACCESS_DENIED,
      responseHeaders: gatewayResponseHeaders,
    });

    this.api.addGatewayResponse("Default5xx", {
      type: apigateway.ResponseType.DEFAULT_5XX,
      responseHeaders: gatewayResponseHeaders,
    });

    this.api.addGatewayResponse("Default4xx", {
      type: apigateway.ResponseType.DEFAULT_4XX,
      responseHeaders: gatewayResponseHeaders,
    });

    // ──────────────────────────────────────────────
    // Custom Lambda Authorizer (Glean JWT validation)
    // ──────────────────────────────────────────────

    const handlerDir = path.join(__dirname, "../../api/handlers");

    const authorizerFn = new NodejsFunction(this, "GleanAuthorizerFn", {
      runtime: Runtime.NODEJS_20_X,
      functionName: "GleanSites-GleanAuthorizer",
      entry: path.join(handlerDir, "glean-authorizer.ts"),
      description: "Custom authorizer — validates Glean OAuth JWTs",
      timeout: cdk.Duration.seconds(5),
      memorySize: 128,
      environment: {
        ...(gleanInstance ? { GLEAN_INSTANCE: gleanInstance } : {}),
        ...(gleanBackendHost ? { GLEAN_BACKEND_HOST: gleanBackendHost } : {}),
      },
      bundling: { minify: true, sourceMap: true },
    });

    const authorizer = new apigateway.TokenAuthorizer(
      this,
      "GleanTokenAuthorizer",
      {
        handler: authorizerFn,
        identitySource: "method.request.header.Authorization",
        resultsCacheTtl: cdk.Duration.seconds(300),
      },
    );

    const authMethodOptions: apigateway.MethodOptions = {
      authorizer,
      authorizationType: apigateway.AuthorizationType.CUSTOM,
    };

    // ──────────────────────────────────────────────
    // Shared environment variables for all Lambdas
    // ──────────────────────────────────────────────

    const tableEnv: Record<string, string> = {
      SITES_TABLE: sitesTable.tableName,
      USER_DATA_TABLE: userDataTable.tableName,
      EVENTS_TABLE: eventsTable.tableName,
      CONFIG_TABLE: configTable.tableName,
      ...(allowedOrigin ? { ALLOWED_ORIGIN: allowedOrigin } : {}),
      ...(adminEmails ? { ADMIN_EMAILS: adminEmails } : {}),
    };

    const nodeJsDefaults = {
      runtime: Runtime.NODEJS_20_X,
      timeout: cdk.Duration.seconds(15),
      memorySize: 256,
      environment: tableEnv,
      bundling: { minify: true, sourceMap: true },
    };

    // ──────────────────────────────────────────────
    // Lambda: sites-handler
    // ──────────────────────────────────────────────

    const sitesHandler = new NodejsFunction(this, "SitesHandler", {
      ...nodeJsDefaults,
      functionName: "GleanSites-SitesHandler",
      entry: path.join(handlerDir, "sites.ts"),
      description: "Sites CRUD + server-side event emission",
    });

    sitesTable.grantReadWriteData(sitesHandler);
    eventsTable.grantWriteData(sitesHandler);
    userDataTable.grantReadWriteData(sitesHandler);
    configTable.grantReadData(sitesHandler);

    // ──────────────────────────────────────────────
    // Lambda: userdata-handler
    // ──────────────────────────────────────────────

    const userDataHandler = new NodejsFunction(this, "UserDataHandler", {
      ...nodeJsDefaults,
      functionName: "GleanSites-UserDataHandler",
      entry: path.join(handlerDir, "userdata.ts"),
      description: "Per-user data: bookmarks, shares, saved runs",
    });

    userDataTable.grantReadWriteData(userDataHandler);
    sitesTable.grantReadData(userDataHandler);
    configTable.grantReadData(userDataHandler);

    // ──────────────────────────────────────────────
    // Lambda: events-handler
    // ──────────────────────────────────────────────

    const eventsHandler = new NodejsFunction(this, "EventsHandler", {
      ...nodeJsDefaults,
      functionName: "GleanSites-EventsHandler",
      entry: path.join(handlerDir, "events.ts"),
      description:
        "Analytics: raw events + daily aggregates + Sites counters + PROFILE upserts",
    });

    eventsTable.grantWriteData(eventsHandler);
    sitesTable.grantWriteData(eventsHandler);
    userDataTable.grantWriteData(eventsHandler);
    configTable.grantReadData(eventsHandler);

    // ──────────────────────────────────────────────
    // Lambda: admin-handler
    // ──────────────────────────────────────────────

    const adminHandler = new NodejsFunction(this, "AdminHandler", {
      ...nodeJsDefaults,
      functionName: "GleanSites-AdminHandler",
      entry: path.join(handlerDir, "admin.ts"),
      description:
        "Admin dashboard: reads daily aggregates, PROFILE records, raw events for drill-downs",
    });

    eventsTable.grantReadData(adminHandler);
    sitesTable.grantReadData(adminHandler);
    userDataTable.grantReadData(adminHandler);
    configTable.grantReadData(adminHandler);

    // ──────────────────────────────────────────────
    // Lambda: config-handler
    // ──────────────────────────────────────────────

    const configHandler = new NodejsFunction(this, "ConfigHandler", {
      ...nodeJsDefaults,
      functionName: "GleanSites-ConfigHandler",
      entry: path.join(handlerDir, "config.ts"),
      description: "Admin config: agent IDs, admin emails management",
    });

    configTable.grantReadWriteData(configHandler);

    // ──────────────────────────────────────────────
    // Lambda: oauth-proxy (token exchange — adds client_secret server-side)
    // ──────────────────────────────────────────────

    const allowedRedirectUri = allowedOrigin
      ? `${allowedOrigin}/glean-callback`
      : "";

    const oauthProxyHandler = new NodejsFunction(this, "OAuthProxyHandler", {
      runtime: Runtime.NODEJS_20_X,
      functionName: "GleanSites-OAuthProxy",
      entry: path.join(handlerDir, "oauth-proxy.ts"),
      description:
        "OAuth token proxy — exchanges auth codes/refresh tokens with Glean (adds client_secret)",
      timeout: cdk.Duration.seconds(15),
      memorySize: 128,
      environment: {
        ...(gleanInstance ? { GLEAN_INSTANCE: gleanInstance } : {}),
        ...(gleanBackendHost ? { GLEAN_BACKEND_HOST: gleanBackendHost } : {}),
        ...(oauthClientId ? { GLEAN_OAUTH_CLIENT_ID: oauthClientId } : {}),
        ...(oauthClientSecret
          ? { GLEAN_OAUTH_CLIENT_SECRET: oauthClientSecret }
          : {}),
        ...(allowedOrigin ? { ALLOWED_ORIGIN: allowedOrigin } : {}),
        ...(allowedRedirectUri
          ? { ALLOWED_REDIRECT_URI: allowedRedirectUri }
          : {}),
      },
      bundling: { minify: true, sourceMap: true },
    });

    // ──────────────────────────────────────────────
    // Lambda: agent-proxy (Glean OAuth token forwarding)
    // ──────────────────────────────────────────────

    let agentProxyHandler: NodejsFunction | undefined;
    if (gleanBackendHost) {
      agentProxyHandler = new NodejsFunction(this, "AgentProxyHandler", {
        runtime: Runtime.NODEJS_20_X,
        functionName: "GleanSites-AgentProxyV2",
        entry: path.join(handlerDir, "agent-proxy.ts"),
        description: "Proxies agent execution to Glean /agents/runs/wait",
        timeout: cdk.Duration.minutes(10),
        memorySize: 256,
        environment: {
          GLEAN_HOST: gleanBackendHost,
          ...(allowedOrigin ? { ALLOWED_ORIGIN: allowedOrigin } : {}),
        },
        bundling: { minify: true, sourceMap: true },
      });
    }

    // ──────────────────────────────────────────────
    // API routes → Lambda integrations
    // ──────────────────────────────────────────────

    const apiRoot = this.api.root.addResource("api");

    // /api/sites
    const sitesResource = apiRoot.addResource("sites");
    const sitesIntegration = new apigateway.LambdaIntegration(sitesHandler);
    sitesResource.addMethod("GET", sitesIntegration, authMethodOptions);
    sitesResource.addMethod("POST", sitesIntegration, authMethodOptions);

    // /api/sites/templates
    const templatesResource = sitesResource.addResource("templates");
    templatesResource.addMethod("GET", sitesIntegration, authMethodOptions);

    // /api/sites/{siteId}
    const siteByIdResource = sitesResource.addResource("{siteId}");
    siteByIdResource.addMethod("GET", sitesIntegration, authMethodOptions);
    siteByIdResource.addMethod("PUT", sitesIntegration, authMethodOptions);
    siteByIdResource.addMethod("DELETE", sitesIntegration, authMethodOptions);

    // /api/sites/{siteId}/duplicate
    const duplicateResource = siteByIdResource.addResource("duplicate");
    duplicateResource.addMethod("POST", sitesIntegration, authMethodOptions);

    // /api/sites/{siteId}/visibility
    const visibilityResource = siteByIdResource.addResource("visibility");
    visibilityResource.addMethod("PUT", sitesIntegration, authMethodOptions);

    // /api/sites/{siteId}/share
    const shareResource = siteByIdResource.addResource("share");
    shareResource.addMethod("POST", sitesIntegration, authMethodOptions);
    shareResource.addMethod("GET", sitesIntegration, authMethodOptions);

    // /api/sites/{siteId}/share/{targetUserId}
    const shareUserResource = shareResource.addResource("{targetUserId}");
    shareUserResource.addMethod("DELETE", sitesIntegration, authMethodOptions);

    // /api/me
    const meResource = apiRoot.addResource("me");
    const userDataIntegration = new apigateway.LambdaIntegration(
      userDataHandler
    );

    // /api/me/bookmarks
    const bookmarksResource = meResource.addResource("bookmarks");
    bookmarksResource.addMethod("GET", userDataIntegration, authMethodOptions);

    // /api/me/bookmarks/{siteId}
    const bookmarkByIdResource = bookmarksResource.addResource("{siteId}");
    bookmarkByIdResource.addMethod("PUT", userDataIntegration, authMethodOptions);
    bookmarkByIdResource.addMethod("DELETE", userDataIntegration, authMethodOptions);

    // /api/me/shares
    const sharesResource = meResource.addResource("shares");
    sharesResource.addMethod("GET", userDataIntegration, authMethodOptions);

    // /api/me/shares/{siteId}
    const shareByIdResource = sharesResource.addResource("{siteId}");
    shareByIdResource.addMethod("DELETE", userDataIntegration, authMethodOptions);

    // /api/me/created
    const createdResource = meResource.addResource("created");
    createdResource.addMethod("GET", userDataIntegration, authMethodOptions);

    // /api/me/sites/{siteId}/runs
    const meSitesResource = meResource.addResource("sites");
    const meSiteByIdResource = meSitesResource.addResource("{siteId}");
    const runsResource = meSiteByIdResource.addResource("runs");
    runsResource.addMethod("GET", userDataIntegration, authMethodOptions);

    // /api/me/sites/{siteId}/runs/{runId}
    const runByIdResource = runsResource.addResource("{runId}");
    runByIdResource.addMethod("PUT", userDataIntegration, authMethodOptions);
    runByIdResource.addMethod("DELETE", userDataIntegration, authMethodOptions);

    // /api/events
    const eventsResource = apiRoot.addResource("events");
    const eventsIntegration = new apigateway.LambdaIntegration(eventsHandler);
    eventsResource.addMethod("POST", eventsIntegration, authMethodOptions);

    // /api/admin
    const adminResource = apiRoot.addResource("admin");
    const adminIntegration = new apigateway.LambdaIntegration(adminHandler);

    // /api/admin/dashboard
    const dashboardResource = adminResource.addResource("dashboard");
    dashboardResource.addMethod("GET", adminIntegration, authMethodOptions);

    // /api/admin/sites
    const adminSitesResource = adminResource.addResource("sites");
    adminSitesResource.addMethod("GET", adminIntegration, authMethodOptions);

    // /api/admin/sites/{siteId}/activity
    const adminSiteByIdResource = adminSitesResource.addResource("{siteId}");
    const adminSiteActivityResource = adminSiteByIdResource.addResource("activity");
    adminSiteActivityResource.addMethod("GET", adminIntegration, authMethodOptions);

    // /api/admin/users
    const adminUsersResource = adminResource.addResource("users");
    adminUsersResource.addMethod("GET", adminIntegration, authMethodOptions);

    // /api/admin/users/{userId}/activity
    const adminUserByIdResource = adminUsersResource.addResource("{userId}");
    const adminUserActivityResource = adminUserByIdResource.addResource("activity");
    adminUserActivityResource.addMethod("GET", adminIntegration, authMethodOptions);

    // /api/admin/events
    const adminEventsResource = adminResource.addResource("events");
    adminEventsResource.addMethod("GET", adminIntegration, authMethodOptions);

    // /api/config
    const configResource = apiRoot.addResource("config");
    const configIntegration = new apigateway.LambdaIntegration(configHandler);
    configResource.addMethod("GET", configIntegration, authMethodOptions);
    configResource.addMethod("PUT", configIntegration, authMethodOptions);

    // /api/config/admin-check
    const adminCheckResource = configResource.addResource("admin-check");
    adminCheckResource.addMethod("GET", configIntegration, authMethodOptions);

    // /api/oauth/token — unauthenticated (user is mid-auth flow, WAF rate-limits apply)
    const oauthResource = apiRoot.addResource("oauth");
    const oauthTokenResource = oauthResource.addResource("token");
    const oauthProxyIntegration = new apigateway.LambdaIntegration(oauthProxyHandler);
    oauthTokenResource.addMethod("POST", oauthProxyIntegration, {
      authorizationType: apigateway.AuthorizationType.NONE,
    });

    // /api/agent-run — custom authorizer validates the Glean token.
    if (agentProxyHandler) {
      const agentRunResource = apiRoot.addResource("agent-run");
      const agentRunIntegration = new apigateway.LambdaIntegration(agentProxyHandler);
      const agentRunMethod = agentRunResource.addMethod("POST", agentRunIntegration, authMethodOptions);

      const cfnMethod = agentRunMethod.node.defaultChild as apigateway.CfnMethod;
      cfnMethod.addPropertyOverride("Integration.TimeoutInMillis", 900_000);
      cfnMethod.addPropertyOverride("Integration.ResponseTransferMode", "STREAM");
      cfnMethod.addPropertyOverride(
        "Integration.Uri",
        `arn:aws:apigateway:${this.region}:lambda:path/2021-11-15/functions/${agentProxyHandler.functionArn}/response-streaming-invocations`,
      );

      this.api.latestDeployment?.addToLogicalId("agent-streaming-v1");
    }

    // ──────────────────────────────────────────────
    // Custom domain (direct APIGW access, bypasses CloudFront for agent calls)
    // ──────────────────────────────────────────────

    if (apiDomainName && hostedZoneId && zoneName) {
      const apiHostedZone = route53.HostedZone.fromHostedZoneAttributes(
        this, "ApiHostedZone", { hostedZoneId, zoneName },
      );

      const apiCertificate = new acm.Certificate(this, "ApiCertificate", {
        domainName: apiDomainName,
        validation: acm.CertificateValidation.fromDns(apiHostedZone),
      });

      const customDomain = new apigateway.DomainName(this, "ApiCustomDomain", {
        domainName: apiDomainName,
        certificate: apiCertificate,
        endpointType: apigateway.EndpointType.REGIONAL,
        securityPolicy: apigateway.SecurityPolicy.TLS_1_2,
      });

      new apigateway.BasePathMapping(this, "ApiBasePathMapping", {
        domainName: customDomain,
        restApi: this.api,
      });

      new route53.ARecord(this, "ApiAliasRecord", {
        zone: apiHostedZone,
        recordName: apiDomainName,
        target: route53.RecordTarget.fromAlias(
          new route53targets.ApiGatewayDomain(customDomain),
        ),
      });

      new cdk.CfnOutput(this, "AgentApiUrl", {
        value: `https://${apiDomainName}`,
        description: "Direct APIGW URL for agent calls (bypasses CloudFront)",
      });
    }

    // ──────────────────────────────────────────────
    // WAF — REGIONAL web ACL for API Gateway
    // ──────────────────────────────────────────────

    const apiWaf = new WafWebAcl(this, "ApiWaf", {
      scope: "REGIONAL",
      aclName: "GleanSites-Api-WAF",
      rateLimitPerIp: 2000,
    });

    const apiStageArn = `arn:aws:apigateway:${this.region}::/restapis/${this.api.restApiId}/stages/${this.api.deploymentStage.stageName}`;
    new wafv2.CfnWebACLAssociation(this, "ApiWafAssociation", {
      webAclArn: apiWaf.webAcl.attrArn,
      resourceArn: apiStageArn,
    });

    // ──────────────────────────────────────────────
    // SNS Topic for alarm notifications
    // ──────────────────────────────────────────────

    const alarmTopic = new sns.Topic(this, "AlarmTopic", {
      topicName: "GleanSites-Alarms",
      displayName: "Glean Sites — CloudWatch Alarms",
    });

    const alarmAction = new cloudwatchActions.SnsAction(alarmTopic);

    // ──────────────────────────────────────────────
    // CloudWatch Alarms
    // ──────────────────────────────────────────────

    const lambdaFunctions: Array<{ name: string; fn: NodejsFunction }> = [
      { name: "Sites", fn: sitesHandler },
      { name: "UserData", fn: userDataHandler },
      { name: "Events", fn: eventsHandler },
      { name: "Admin", fn: adminHandler },
      { name: "Config", fn: configHandler },
      { name: "OAuthProxy", fn: oauthProxyHandler },
    ];
    if (agentProxyHandler) {
      lambdaFunctions.push({ name: "AgentProxy", fn: agentProxyHandler });
    }

    for (const { name, fn } of lambdaFunctions) {
      const alarm = new cloudwatch.Alarm(this, `${name}ErrorRateAlarm`, {
        alarmName: `GleanSites-${name}-ErrorRate`,
        alarmDescription: `${name} Lambda error rate > 5% over 5 minutes`,
        metric: new cloudwatch.MathExpression({
          expression: "errors / invocations * 100",
          usingMetrics: {
            errors: fn.metricErrors({ period: cdk.Duration.minutes(5) }),
            invocations: fn.metricInvocations({ period: cdk.Duration.minutes(5) }),
          },
        }),
        threshold: 5,
        evaluationPeriods: 1,
        comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
        treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
      });
      alarm.addAlarmAction(alarmAction);
    }

    const api5xxAlarm = new cloudwatch.Alarm(this, "Api5xxAlarm", {
      alarmName: "GleanSites-Api-5xx",
      alarmDescription: "API Gateway 5xx responses > 0 in 5 minutes",
      metric: this.api.metricServerError({
        period: cdk.Duration.minutes(5),
        statistic: "Sum",
      }),
      threshold: 0,
      evaluationPeriods: 1,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    api5xxAlarm.addAlarmAction(alarmAction);

    const apiLatencyAlarm = new cloudwatch.Alarm(this, "ApiLatencyAlarm", {
      alarmName: "GleanSites-Api-HighLatency",
      alarmDescription: "API Gateway p99 latency > 5s over 5 minutes",
      metric: this.api.metricLatency({
        period: cdk.Duration.minutes(5),
        statistic: "p99",
      }),
      threshold: 5000,
      evaluationPeriods: 2,
      comparisonOperator: cloudwatch.ComparisonOperator.GREATER_THAN_THRESHOLD,
      treatMissingData: cloudwatch.TreatMissingData.NOT_BREACHING,
    });
    apiLatencyAlarm.addAlarmAction(alarmAction);

    // ──────────────────────────────────────────────
    // Outputs
    // ──────────────────────────────────────────────

    new cdk.CfnOutput(this, "ApiEndpoint", {
      value: this.api.url,
      description: "API Gateway endpoint URL",
    });
  }
}

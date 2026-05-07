import * as cdk from "aws-cdk-lib";
import * as iam from "aws-cdk-lib/aws-iam";
import { Construct } from "constructs";

export interface CICDStackProps extends cdk.StackProps {
  /**
   * GitHub repository in "owner/repo" format.
   * Used to scope the OIDC trust policy so only this repo can assume the role.
   */
  githubRepo: string;
}

export class CICDStack extends cdk.Stack {
  readonly gitHubActionsRole: iam.Role;

  constructor(scope: Construct, id: string, props: CICDStackProps) {
    super(scope, id, props);

    const { githubRepo } = props;

    // ──────────────────────────────────────────────
    // GitHub Actions OIDC Identity Provider
    // ──────────────────────────────────────────────

    const oidcProvider = new iam.OpenIdConnectProvider(this, "GitHubOidc", {
      url: "https://token.actions.githubusercontent.com",
      clientIds: ["sts.amazonaws.com"],
      thumbprints: ["1c58a3a8518e8759bf075b76b750d4f2df264fcd"],
    });

    // ──────────────────────────────────────────────
    // IAM Role assumed by GitHub Actions via OIDC
    //
    // Trust policy: only workflows from the specified repo can assume this role.
    // Permissions are scoped to the services CDK needs for this project.
    // ──────────────────────────────────────────────

    this.gitHubActionsRole = new iam.Role(this, "GitHubActionsRole", {
      roleName: "GleanSites-GitHubActions",
      assumedBy: new iam.WebIdentityPrincipal(
        oidcProvider.openIdConnectProviderArn,
        {
          StringEquals: {
            "token.actions.githubusercontent.com:aud": "sts.amazonaws.com",
          },
          StringLike: {
            "token.actions.githubusercontent.com:sub": `repo:${githubRepo}:ref:refs/heads/main`,
          },
        },
      ),
      maxSessionDuration: cdk.Duration.hours(1),
      inlinePolicies: {
        CdkDeployPolicy: new iam.PolicyDocument({
          statements: [
            new iam.PolicyStatement({
              sid: "CloudFormationGleanSites",
              actions: ["cloudformation:*"],
              resources: [
                `arn:aws:cloudformation:${this.region}:${this.account}:stack/GleanSites*/*`,
                `arn:aws:cloudformation:${this.region}:${this.account}:stack/CDKToolkit/*`,
              ],
            }),
            new iam.PolicyStatement({
              sid: "CloudFormationRead",
              actions: ["cloudformation:ListStacks", "cloudformation:GetTemplate"],
              resources: ["*"],
            }),
            new iam.PolicyStatement({
              sid: "S3GleanSites",
              actions: ["s3:*"],
              resources: [
                `arn:aws:s3:::glean-sites-*`,
                `arn:aws:s3:::glean-sites-*/*`,
                `arn:aws:s3:::cdk-*-assets-${this.account}-${this.region}`,
                `arn:aws:s3:::cdk-*-assets-${this.account}-${this.region}/*`,
              ],
            }),
            new iam.PolicyStatement({
              sid: "CloudFrontManage",
              actions: ["cloudfront:*"],
              resources: [`arn:aws:cloudfront::${this.account}:distribution/*`],
            }),
            new iam.PolicyStatement({
              sid: "CloudFrontFunctions",
              actions: ["cloudfront:*"],
              resources: [`arn:aws:cloudfront::${this.account}:function/*`],
            }),
            new iam.PolicyStatement({
              sid: "LambdaGleanSites",
              actions: ["lambda:*"],
              resources: [`arn:aws:lambda:${this.region}:${this.account}:function:GleanSites-*`],
            }),
            new iam.PolicyStatement({
              sid: "ApiGatewayManage",
              actions: ["apigateway:*"],
              resources: [`arn:aws:apigateway:${this.region}::/*`],
            }),
            new iam.PolicyStatement({
              sid: "DynamoDBGleanSites",
              actions: ["dynamodb:*"],
              resources: [
                `arn:aws:dynamodb:${this.region}:${this.account}:table/GleanSites-*`,
                `arn:aws:dynamodb:${this.region}:${this.account}:table/GleanSites-*/index/*`,
              ],
            }),
            new iam.PolicyStatement({
              sid: "Route53Manage",
              actions: ["route53:*"],
              resources: ["arn:aws:route53:::hostedzone/*"],
            }),
            new iam.PolicyStatement({
              sid: "Route53List",
              actions: ["route53:ListHostedZones", "route53:GetChange"],
              resources: ["*"],
            }),
            new iam.PolicyStatement({
              sid: "ACMManage",
              actions: ["acm:*"],
              resources: [`arn:aws:acm:${this.region}:${this.account}:certificate/*`],
            }),
            new iam.PolicyStatement({
              sid: "ACMRequest",
              actions: ["acm:RequestCertificate", "acm:ListCertificates"],
              resources: ["*"],
            }),
            new iam.PolicyStatement({
              sid: "IAMGleanSitesRoles",
              actions: [
                "iam:PassRole",
                "iam:GetRole",
                "iam:CreateRole",
                "iam:DeleteRole",
                "iam:AttachRolePolicy",
                "iam:DetachRolePolicy",
                "iam:PutRolePolicy",
                "iam:DeleteRolePolicy",
                "iam:GetRolePolicy",
                "iam:TagRole",
                "iam:UntagRole",
                "iam:ListRolePolicies",
                "iam:ListAttachedRolePolicies",
              ],
              resources: [`arn:aws:iam::${this.account}:role/GleanSites*`],
            }),
            new iam.PolicyStatement({
              sid: "CloudWatchGleanSites",
              actions: ["cloudwatch:*", "logs:*"],
              resources: [
                `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/GleanSites-*`,
                `arn:aws:logs:${this.region}:${this.account}:log-group:/aws/lambda/GleanSites-*:*`,
                `arn:aws:cloudwatch:${this.region}:${this.account}:alarm:GleanSites-*`,
              ],
            }),
            new iam.PolicyStatement({
              sid: "SSMRead",
              actions: ["ssm:GetParameter", "ssm:GetParameters"],
              resources: [`arn:aws:ssm:${this.region}:${this.account}:parameter/cdk-bootstrap/*`],
            }),
            new iam.PolicyStatement({
              sid: "STSCdkRoles",
              actions: ["sts:AssumeRole"],
              resources: [`arn:aws:iam::${this.account}:role/cdk-*`],
            }),
            new iam.PolicyStatement({
              sid: "WAFManage",
              actions: ["wafv2:*"],
              resources: [
                `arn:aws:wafv2:${this.region}:${this.account}:regional/webacl/GleanSites-*`,
                `arn:aws:wafv2:${this.region}:${this.account}:global/webacl/GleanSites-*`,
              ],
            }),
            new iam.PolicyStatement({
              sid: "WAFList",
              actions: ["wafv2:ListWebACLs"],
              resources: ["*"],
            }),
          ],
        }),
      },
    });

    this.gitHubActionsRole.applyRemovalPolicy(cdk.RemovalPolicy.RETAIN);

    // ──────────────────────────────────────────────
    // Outputs
    // ──────────────────────────────────────────────

    new cdk.CfnOutput(this, "GitHubActionsRoleArn", {
      value: this.gitHubActionsRole.roleArn,
      description:
        "IAM Role ARN for GitHub Actions — set as AWS_OIDC_ROLE_ARN secret in the repo",
    });

    new cdk.CfnOutput(this, "OidcProviderArn", {
      value: oidcProvider.openIdConnectProviderArn,
      description: "GitHub OIDC Identity Provider ARN",
    });
  }
}

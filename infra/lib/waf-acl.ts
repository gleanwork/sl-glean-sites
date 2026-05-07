/**
 * Reusable WAFv2 Web ACL construct.
 *
 * Creates a Web ACL with AWS managed rule groups covering OWASP Top 10,
 * IP reputation, known bad inputs, and SQL injection. Used by both the
 * CloudFront distribution (CLOUDFRONT scope) and API Gateway (REGIONAL scope).
 */

import * as cdk from "aws-cdk-lib";
import * as wafv2 from "aws-cdk-lib/aws-wafv2";
import { Construct } from "constructs";

export interface WafWebAclProps {
  /** WAF scope: CLOUDFRONT for CloudFront distributions, REGIONAL for APIGW / ALB. */
  scope: "CLOUDFRONT" | "REGIONAL";
  /** Human-readable name for the Web ACL (e.g. "GleanSites-CF-WAF"). */
  aclName: string;
  /** Max requests per IP in a 5-minute window before blocking. Default: 2000. */
  rateLimitPerIp?: number;
}

export class WafWebAcl extends Construct {
  readonly webAcl: wafv2.CfnWebACL;

  constructor(scope: Construct, id: string, props: WafWebAclProps) {
    super(scope, id);

    const rateLimit = props.rateLimitPerIp ?? 2000;

    this.webAcl = new wafv2.CfnWebACL(this, "WebACL", {
      name: props.aclName,
      scope: props.scope,
      defaultAction: { allow: {} },
      visibilityConfig: {
        cloudWatchMetricsEnabled: true,
        metricName: props.aclName,
        sampledRequestsEnabled: true,
      },
      rules: [
        // ── 1. Rate-based rule ──────────────────────────────────────
        {
          name: "RateLimit",
          priority: 1,
          action: { block: {} },
          statement: {
            rateBasedStatement: {
              limit: rateLimit,
              aggregateKeyType: "IP",
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${props.aclName}-RateLimit`,
            sampledRequestsEnabled: true,
          },
        },

        // ── 2. IP Reputation List ───────────────────────────────────
        {
          name: "AWSIpReputation",
          priority: 2,
          overrideAction: { none: {} },
          statement: {
            managedRuleGroupStatement: {
              vendorName: "AWS",
              name: "AWSManagedRulesAmazonIpReputationList",
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${props.aclName}-IpReputation`,
            sampledRequestsEnabled: true,
          },
        },

        // ── 3. Common Rule Set (OWASP Top 10 baseline) ─────────────
        {
          name: "AWSCommonRules",
          priority: 3,
          overrideAction: { none: {} },
          statement: {
            managedRuleGroupStatement: {
              vendorName: "AWS",
              name: "AWSManagedRulesCommonRuleSet",
              excludedRules: [
                // SizeRestrictions_BODY blocks requests with bodies > 8 KB.
                // Our API sends site snapshots (elements+layout) that legitimately
                // exceed this. The API Gateway 10 MB limit is sufficient protection.
                { name: "SizeRestrictions_BODY" },
              ],
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${props.aclName}-CommonRules`,
            sampledRequestsEnabled: true,
          },
        },

        // ── 4. Known Bad Inputs (Log4j, deserialization, etc.) ──────
        {
          name: "AWSKnownBadInputs",
          priority: 4,
          overrideAction: { none: {} },
          statement: {
            managedRuleGroupStatement: {
              vendorName: "AWS",
              name: "AWSManagedRulesKnownBadInputsRuleSet",
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${props.aclName}-KnownBadInputs`,
            sampledRequestsEnabled: true,
          },
        },

        // ── 5. SQL Injection ────────────────────────────────────────
        {
          name: "AWSSQLInjection",
          priority: 5,
          overrideAction: { none: {} },
          statement: {
            managedRuleGroupStatement: {
              vendorName: "AWS",
              name: "AWSManagedRulesSQLiRuleSet",
            },
          },
          visibilityConfig: {
            cloudWatchMetricsEnabled: true,
            metricName: `${props.aclName}-SQLi`,
            sampledRequestsEnabled: true,
          },
        },
      ],
    });
  }
}

import "server-only";
import { ApplicationFailure } from "@temporalio/common";
import { prisma } from "../db/prisma";
import { ProviderAuthError } from "../providers/auth-error";
import { ProviderCallError, providerErrorCodeFromError } from "../providers/call-error";
import { DeploymentAdmissionExhaustedError } from "../providers/execution-extension-errors";
import { ProviderChainError } from "../rank-check/provider-chain-error";
import { RankCheckRunnerError } from "../rank-check/runner-error";
import {
  BALANCE_EXHAUSTED_FAILURE,
  BUDGET_EXHAUSTED_FAILURE,
  RANK_CHECK_CLOSED_FAILURE,
} from "./rank-check-activity-contract";

export async function handleRankCheckProviderFailure(input: {
  error: unknown;
  rankCheckId?: string;
  inline?: boolean;
  paidCallClaimed: boolean;
}): Promise<never> {
  const { error, rankCheckId, inline, paidCallClaimed } = input;
  if (error instanceof ProviderChainError) {
    if (rankCheckId) {
      const result = await prisma.rankCheck.updateMany({
        data: {
          attempts: error.attempts.map(({ message, provider, reason }) => ({
            message,
            provider,
            ...(reason ? { reason } : {}),
          })),
          errorCode: error.deferralReason ? null : error.dominantCode,
        },
        where: { id: rankCheckId, status: "running" },
      });
      if (result.count === 0) {
        throw ApplicationFailure.create({
          message: "Rank check was closed before its result could be persisted.",
          nonRetryable: true,
          type: RANK_CHECK_CLOSED_FAILURE,
        });
      }
    }
    if (error.deferralReason) {
      throw ApplicationFailure.create({
        message: error.deferralReason,
        nonRetryable: true,
        type: error.deferralReason,
      });
    }
    if (
      error.attempts.some((attempt) => attempt.reason === "account_blocked") &&
      error.attempts.some((attempt) => attempt.reason === "provider_failed")
    ) {
      throw ApplicationFailure.create({
        message: error.message,
        nonRetryable: true,
        type: "provider_chain_failed",
      });
    }
    const allocationExhausted =
      error.attempts.length > 0 &&
      error.attempts.every(
        (attempt) =>
          attempt.reason === "allocation_exhausted" || attempt.reason === "funding_exhausted",
      );
    if (
      allocationExhausted ||
      error.fundingExhaustion ||
      error.admissionExhaustion instanceof DeploymentAdmissionExhaustedError
    ) {
      if (
        inline &&
        (error.fundingExhaustion ||
          error.admissionExhaustion instanceof DeploymentAdmissionExhaustedError)
      ) {
        throw error;
      }
      throw ApplicationFailure.create({
        message: error.message,
        nonRetryable: true,
        type:
          error.admissionExhaustion instanceof DeploymentAdmissionExhaustedError &&
          error.admissionExhaustion.reason === "balance"
            ? BALANCE_EXHAUSTED_FAILURE
            : BUDGET_EXHAUSTED_FAILURE,
      });
    }
    const { dominantCode } = error;
    if (
      dominantCode === "provider_capacity_unavailable" ||
      dominantCode === "provider_billing" ||
      dominantCode === "provider_auth" ||
      dominantCode === "provider_account_restricted" ||
      dominantCode === "provider_validation" ||
      (paidCallClaimed && !inline)
    ) {
      throw ApplicationFailure.create({
        message: error.message,
        nonRetryable: true,
        type: dominantCode,
      });
    }
    throw error;
  }
  if (error instanceof RankCheckRunnerError && paidCallClaimed && !inline) {
    if (rankCheckId) {
      const errorCode =
        error.cause instanceof ProviderCallError || error.cause instanceof ProviderAuthError
          ? providerErrorCodeFromError(error.cause)
          : error.code;
      await prisma.rankCheck.updateMany({
        data: { errorCode },
        where: { id: rankCheckId, status: "running" },
      });
    }
    throw ApplicationFailure.create({
      message: error.message,
      nonRetryable: true,
      type: error.code,
    });
  }
  throw error;
}

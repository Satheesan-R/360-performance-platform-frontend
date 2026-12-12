"use client";
import type { RequestRow } from "./completion.types";
import { CompletionMutationForm, type MutationProps } from "./completion-request-form";
export default function CompletionReviewForm(props: MutationProps & { request: RequestRow }) { return <CompletionMutationForm {...props} />; }

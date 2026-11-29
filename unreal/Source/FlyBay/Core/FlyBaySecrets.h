#pragma once

#include "CoreMinimal.h"

/** Reads API keys from Config/Secrets.ini (gitignored). See Config/Secrets.ini.example. */
struct FLYBAY_API FFlyBaySecrets
{
	/** Returns the value of [Section] Key, or an empty string if missing. */
	static FString Get(const TCHAR* Section, const TCHAR* Key);

	static FString CesiumIonToken() { return Get(TEXT("Cesium"), TEXT("IonAccessToken")); }
	static FString AisStreamKey() { return Get(TEXT("AisStream"), TEXT("ApiKey")); }
};

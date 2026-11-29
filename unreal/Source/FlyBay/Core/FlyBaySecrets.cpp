#include "Core/FlyBaySecrets.h"
#include "FlyBay.h"
#include "Misc/ConfigCacheIni.h"
#include "Misc/Paths.h"

FString FFlyBaySecrets::Get(const TCHAR* Section, const TCHAR* Key)
{
	static TOptional<FConfigFile> Cached;
	if (!Cached.IsSet())
	{
		Cached.Emplace();
		const FString Path = FPaths::Combine(FPaths::ProjectConfigDir(), TEXT("Secrets.ini"));
		if (FPaths::FileExists(Path))
		{
			Cached->Read(Path);
		}
		else
		{
			UE_LOG(LogFlyBay, Warning, TEXT("Secrets file not found at %s (copy Secrets.ini.example)."), *Path);
		}
	}

	FString Value;
	Cached->GetString(Section, Key, Value);
	return Value.TrimStartAndEnd();
}

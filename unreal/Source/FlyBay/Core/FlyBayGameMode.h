#pragma once

#include "CoreMinimal.h"
#include "GameFramework/GameModeBase.h"
#include "World/BayGeo.h"
#include "FlyBayGameMode.generated.h"

class ACesiumGeoreference;
class ACesium3DTileset;
class ACesiumSunSky;

/**
 * Builds the Bay Area world at runtime (georeference, Google Photorealistic 3D Tiles, sun/sky)
 * so the game runs on an empty map. Actors already placed in the level are reused instead.
 */
UCLASS()
class FLYBAY_API AFlyBayGameMode : public AGameModeBase
{
	GENERATED_BODY()

public:
	AFlyBayGameMode();

	virtual void InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage) override;
	virtual AActor* ChoosePlayerStart_Implementation(AController* Player) override;
	virtual void RestartPlayer(AController* NewPlayer) override;

	UFUNCTION(BlueprintPure, Category = "FlyBay")
	ACesiumGeoreference* GetGeoreference() const { return Georeference; }

	UFUNCTION(BlueprintPure, Category = "FlyBay")
	ACesiumSunSky* GetSunSky() const { return SunSky; }

	/** Index into BayGeo::SpawnPoints(). Override with ?Spawn=N on the URL. */
	UPROPERTY(EditAnywhere, Category = "FlyBay")
	int32 SpawnIndex = 0;

	/** Lower is sharper. Google tiles look good at 8-16; raise for performance. */
	UPROPERTY(EditAnywhere, Category = "FlyBay|Quality")
	double MaximumScreenSpaceError = 12.0;

	/** Unreal transform for a spawn point, at its height and heading. */
	FTransform SpawnPointToTransform(const FBaySpawnPoint& Point) const;

private:
	void EnsureWorld();

	UPROPERTY() TObjectPtr<ACesiumGeoreference> Georeference;
	UPROPERTY() TObjectPtr<ACesium3DTileset> Tileset;
	UPROPERTY() TObjectPtr<ACesiumSunSky> SunSky;
};

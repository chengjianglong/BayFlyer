#include "Core/FlyBayGameMode.h"
#include "FlyBay.h"
#include "Core/FlyBaySecrets.h"
#include "Aircraft/ArcadePlanePawn.h"
#include "UI/FlyBayHUD.h"

#include "Cesium3DTileset.h"
#include "CesiumGeoreference.h"
#include "CesiumSunSky.h"
#include "EngineUtils.h"
#include "Kismet/GameplayStatics.h"
#include "Misc/DateTime.h"

AFlyBayGameMode::AFlyBayGameMode()
{
	DefaultPawnClass = AArcadePlanePawn::StaticClass();
	HUDClass = AFlyBayHUD::StaticClass();
}

void AFlyBayGameMode::InitGame(const FString& MapName, const FString& Options, FString& ErrorMessage)
{
	Super::InitGame(MapName, Options, ErrorMessage);

	if (UGameplayStatics::HasOption(Options, TEXT("Spawn")))
	{
		SpawnIndex = UGameplayStatics::GetIntOption(Options, TEXT("Spawn"), SpawnIndex);
	}
	SpawnIndex = FMath::Clamp(SpawnIndex, 0, BayGeo::SpawnPoints().Num() - 1);

	EnsureWorld();
}

void AFlyBayGameMode::EnsureWorld()
{
	UWorld* World = GetWorld();

	// Georeference: reuse a placed one or create the default.
	Georeference = ACesiumGeoreference::GetDefaultGeoreference(World);
	Georeference->SetOriginLongitudeLatitudeHeight(
		FVector(BayGeo::OriginLongitude, BayGeo::OriginLatitude, 0.0));

	// Google Photorealistic 3D Tiles via Cesium ion.
	for (TActorIterator<ACesium3DTileset> It(World); It; ++It)
	{
		Tileset = *It;
		break;
	}
	if (!Tileset)
	{
		const FString Token = FFlyBaySecrets::CesiumIonToken();
		if (Token.IsEmpty())
		{
			UE_LOG(LogFlyBay, Error,
				TEXT("No Cesium ion token: set [Cesium] IonAccessToken in Config/Secrets.ini. The city will not load."));
		}

		FActorSpawnParameters Params;
		Params.Name = TEXT("GooglePhotorealistic3DTiles");
		Tileset = World->SpawnActor<ACesium3DTileset>(Params);
		Tileset->SetGeoreference(Georeference);
		Tileset->SetTilesetSource(ETilesetSource::FromCesiumIon);
		Tileset->SetIonAssetID(BayGeo::GooglePhotorealisticAssetId);
		Tileset->SetIonAccessToken(Token);
		Tileset->SetMaximumScreenSpaceError(MaximumScreenSpaceError);
	}

	// Sun & sky with real solar position for today, Pacific time.
	for (TActorIterator<ACesiumSunSky> It(World); It; ++It)
	{
		SunSky = *It;
		break;
	}
	if (!SunSky)
	{
		SunSky = World->SpawnActor<ACesiumSunSky>();
	}
	const FDateTime Now = FDateTime::Now();
	SunSky->TimeZone = -8.0;
	SunSky->UseDaylightSavingTime = true;
	SunSky->Year = Now.GetYear();
	SunSky->Month = Now.GetMonth();
	SunSky->Day = Now.GetDay();
	SunSky->SolarTime = 16.5; // late-afternoon golden light by default
	SunSky->UpdateSun();
}

FTransform AFlyBayGameMode::SpawnPointToTransform(const FBaySpawnPoint& Point) const
{
	const FVector Location = Georeference->TransformLongitudeLatitudeHeightPositionToUnreal(
		FVector(Point.Longitude, Point.Latitude, BayGeo::MslToEllipsoid(Point.HeightMSL)));

	// East-South-Up frame at the spawn point; compass heading -> yaw (0 = east, -90 = north).
	const FRotator LocalRotation(0.0, Point.HeadingDeg - 90.0, 0.0);
	const FRotator Rotation =
		Georeference->TransformEastSouthUpRotatorToUnreal(LocalRotation, Location);

	return FTransform(Rotation, Location);
}

AActor* AFlyBayGameMode::ChoosePlayerStart_Implementation(AController* Player)
{
	// We spawn from geographic coordinates instead of PlayerStart actors (see RestartPlayer).
	return nullptr;
}

void AFlyBayGameMode::RestartPlayer(AController* NewPlayer)
{
	if (!NewPlayer || NewPlayer->IsPendingKillPending())
	{
		return;
	}
	const FTransform SpawnTransform = SpawnPointToTransform(BayGeo::SpawnPoints()[SpawnIndex]);
	RestartPlayerAtTransform(NewPlayer, SpawnTransform);
}

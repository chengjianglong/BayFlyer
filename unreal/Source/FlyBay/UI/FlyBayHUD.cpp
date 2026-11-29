#include "UI/FlyBayHUD.h"
#include "Aircraft/ArcadeFlightComponent.h"
#include "Aircraft/ArcadePlanePawn.h"
#include "Core/FlyBayGameMode.h"
#include "Core/FlyBaySecrets.h"
#include "World/BayGeo.h"

#include "CesiumGeoreference.h"
#include "CesiumSunSky.h"
#include "Engine/Canvas.h"
#include "Engine/Engine.h"

namespace
{
	constexpr double MsToKnots = 1.943844;
	constexpr double MetresToFeet = 3.28084;
}

void AFlyBayHUD::DrawHUD()
{
	Super::DrawHUD();

	const AArcadePlanePawn* Plane = Cast<AArcadePlanePawn>(GetOwningPawn());
	const AFlyBayGameMode* GM = GetWorld()->GetAuthGameMode<AFlyBayGameMode>();
	if (!Plane || !GM || !GM->GetGeoreference())
	{
		return;
	}
	const UArcadeFlightComponent* Flight = Plane->GetFlight();
	const ACesiumGeoreference* Geo = GM->GetGeoreference();

	const FVector Location = Plane->GetActorLocation();
	const FVector LLH = Geo->TransformUnrealPositionToLongitudeLatitudeHeight(Location);
	const FRotator Local = Geo->TransformUnrealRotatorToEastSouthUp(Plane->GetActorRotation(), Location);
	const double Heading = FMath::Fmod(Local.Yaw + 90.0 + 360.0, 360.0);

	UFont* Font = GEngine->GetMediumFont();
	const FLinearColor Green(0.4f, 1.0f, 0.5f);
	const float X = 40.0f;
	float Y = 40.0f;
	auto Line = [&](const FString& Text, const FLinearColor& Color)
	{
		DrawText(Text, Color, X, Y, Font, 1.4f);
		Y += 30.0f;
	};

	Line(FString::Printf(TEXT("SPD  %4.0f kt"), Flight->GetSpeedMS() * MsToKnots), Green);
	Line(FString::Printf(TEXT("ALT  %5.0f ft"), BayGeo::EllipsoidToMsl(LLH.Z) * MetresToFeet), Green);
	Line(FString::Printf(TEXT("HDG  %03.0f"), Heading), Green);
	Line(FString::Printf(TEXT("THR  %3.0f %%"), Flight->GetThrottle() * 100.0), Green);
	Line(FString::Printf(TEXT("POS  %.4f, %.4f"), LLH.Y, LLH.X), Green);

	if (const ACesiumSunSky* Sky = GM->GetSunSky())
	{
		const int32 Hours = FMath::FloorToInt(Sky->SolarTime);
		const int32 Minutes = FMath::FloorToInt((Sky->SolarTime - Hours) * 60.0);
		Line(FString::Printf(TEXT("TIME %02d:%02d"), Hours, Minutes), Green);
	}
	Line(FString::Printf(TEXT("SPAWN %s"), *BayGeo::SpawnPoints()[GM->SpawnIndex].Name), Green);

	if (Flight->IsCrashed())
	{
		Line(TEXT("CRASHED - respawning..."), FLinearColor::Red);
	}
	else if (Flight->IsStalling())
	{
		Line(TEXT("STALL"), FLinearColor(1.0f, 0.6f, 0.1f));
	}

	if (FFlyBaySecrets::CesiumIonToken().IsEmpty())
	{
		Line(TEXT("No Cesium ion token: add it to Config/Secrets.ini"), FLinearColor::Red);
	}

	const FString Help = TEXT("W/S throttle | arrows/mouse pitch+roll | A/D yaw | C camera | T/G time | R respawn | N next spawn");
	DrawText(Help, FLinearColor(1, 1, 1, 0.7f), X, Canvas->ClipY - 50.0f, Font, 1.1f);
}

#pragma once

#include "CoreMinimal.h"
#include "GameFramework/HUD.h"
#include "FlyBayHUD.generated.h"

/** Minimal canvas HUD: airspeed, altitude, heading, throttle, time, and status. */
UCLASS()
class FLYBAY_API AFlyBayHUD : public AHUD
{
	GENERATED_BODY()

public:
	virtual void DrawHUD() override;
};

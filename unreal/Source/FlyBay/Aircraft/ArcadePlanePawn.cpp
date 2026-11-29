#include "Aircraft/ArcadePlanePawn.h"
#include "Aircraft/ArcadeFlightComponent.h"
#include "Core/FlyBayGameMode.h"
#include "FlyBay.h"

#include "Camera/CameraComponent.h"
#include "CesiumSunSky.h"
#include "Components/BoxComponent.h"
#include "Components/StaticMeshComponent.h"
#include "EnhancedInputComponent.h"
#include "EnhancedInputSubsystems.h"
#include "Engine/LocalPlayer.h"
#include "GameFramework/PlayerController.h"
#include "GameFramework/SpringArmComponent.h"
#include "InputAction.h"
#include "InputMappingContext.h"
#include "InputModifiers.h"
#include "TimerManager.h"
#include "UObject/ConstructorHelpers.h"

namespace
{
	UStaticMeshComponent* MakePart(AActor* Owner, USceneComponent* Parent, FName Name, UStaticMesh* Mesh,
		const FVector& Offset, const FVector& Scale)
	{
		UStaticMeshComponent* Part = Owner->CreateDefaultSubobject<UStaticMeshComponent>(Name);
		Part->SetupAttachment(Parent);
		Part->SetStaticMesh(Mesh);
		Part->SetRelativeLocation(Offset);
		Part->SetRelativeScale3D(Scale);
		Part->SetCollisionEnabled(ECollisionEnabled::NoCollision);
		return Part;
	}
}

AArcadePlanePawn::AArcadePlanePawn()
{
	PrimaryActorTick.bCanEverTick = false;

	Collision = CreateDefaultSubobject<UBoxComponent>(TEXT("Collision"));
	Collision->SetBoxExtent(FVector(450.0, 500.0, 120.0));
	Collision->SetCollisionProfileName(UCollisionProfile::Pawn_ProfileName);
	RootComponent = Collision;

	// Placeholder airframe from engine cubes (100 cm). Swap for a real CC0 mesh later.
	static ConstructorHelpers::FObjectFinder<UStaticMesh> Cube(TEXT("/Engine/BasicShapes/Cube.Cube"));
	UStaticMesh* CubeMesh = Cube.Object;
	Fuselage = MakePart(this, Collision, TEXT("Fuselage"), CubeMesh, FVector::ZeroVector, FVector(8.0, 1.0, 1.0));
	Wing = MakePart(this, Collision, TEXT("Wing"), CubeMesh, FVector(50.0, 0.0, 0.0), FVector(1.6, 10.0, 0.15));
	Tail = MakePart(this, Collision, TEXT("Tail"), CubeMesh, FVector(-360.0, 0.0, 60.0), FVector(0.8, 3.0, 0.1));

	ChaseArm = CreateDefaultSubobject<USpringArmComponent>(TEXT("ChaseArm"));
	ChaseArm->SetupAttachment(Collision);
	ChaseArm->TargetArmLength = 1800.0f;
	ChaseArm->SocketOffset = FVector(0.0, 0.0, 350.0);
	ChaseArm->bDoCollisionTest = false;
	ChaseArm->bEnableCameraLag = true;
	ChaseArm->bEnableCameraRotationLag = true;
	ChaseArm->CameraLagSpeed = 8.0f;
	ChaseArm->CameraRotationLagSpeed = 5.0f;

	ChaseCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("ChaseCamera"));
	ChaseCamera->SetupAttachment(ChaseArm);
	ChaseCamera->SetFieldOfView(75.0f);

	CockpitCamera = CreateDefaultSubobject<UCameraComponent>(TEXT("CockpitCamera"));
	CockpitCamera->SetupAttachment(Collision);
	CockpitCamera->SetRelativeLocation(FVector(250.0, 0.0, 90.0));
	CockpitCamera->SetFieldOfView(85.0f);
	CockpitCamera->SetAutoActivate(false);

	Flight = CreateDefaultSubobject<UArcadeFlightComponent>(TEXT("Flight"));
}

void AArcadePlanePawn::BeginPlay()
{
	Super::BeginPlay();
	Flight->OnCrashed.AddDynamic(this, &AArcadePlanePawn::HandleCrash);
	Flight->ResetFlight(GetActorTransform());
}

void AArcadePlanePawn::BuildInput()
{
	if (Mapping)
	{
		return;
	}

	auto MakeAction = [this](const TCHAR* Name, EInputActionValueType Type)
	{
		UInputAction* Action = NewObject<UInputAction>(this, Name);
		Action->ValueType = Type;
		return Action;
	};
	auto Negate = [this](FEnhancedActionKeyMapping& M)
	{
		M.Modifiers.Add(NewObject<UInputModifierNegate>(this));
	};
	auto Scale = [this](FEnhancedActionKeyMapping& M, float S)
	{
		UInputModifierScalar* Mod = NewObject<UInputModifierScalar>(this);
		Mod->Scalar = FVector(S);
		M.Modifiers.Add(Mod);
	};

	Mapping = NewObject<UInputMappingContext>(this, TEXT("IMC_Flight"));

	ThrottleAction = MakeAction(TEXT("IA_Throttle"), EInputActionValueType::Axis1D);
	Mapping->MapKey(ThrottleAction, EKeys::W);
	Negate(Mapping->MapKey(ThrottleAction, EKeys::S));
	Mapping->MapKey(ThrottleAction, EKeys::Gamepad_RightY);

	// Pitch: + = nose up. Down arrow / stick back pulls the nose up.
	PitchAction = MakeAction(TEXT("IA_Pitch"), EInputActionValueType::Axis1D);
	Mapping->MapKey(PitchAction, EKeys::Down);
	Negate(Mapping->MapKey(PitchAction, EKeys::Up));
	Negate(Mapping->MapKey(PitchAction, EKeys::Gamepad_LeftY));

	MousePitchAction = MakeAction(TEXT("IA_MousePitch"), EInputActionValueType::Axis1D);
	Scale(Mapping->MapKey(MousePitchAction, EKeys::MouseY), MouseSensitivity);

	RollAction = MakeAction(TEXT("IA_Roll"), EInputActionValueType::Axis1D);
	Mapping->MapKey(RollAction, EKeys::Right);
	Negate(Mapping->MapKey(RollAction, EKeys::Left));
	Mapping->MapKey(RollAction, EKeys::Gamepad_LeftX);

	MouseRollAction = MakeAction(TEXT("IA_MouseRoll"), EInputActionValueType::Axis1D);
	Scale(Mapping->MapKey(MouseRollAction, EKeys::MouseX), MouseSensitivity);

	YawAction = MakeAction(TEXT("IA_Yaw"), EInputActionValueType::Axis1D);
	Mapping->MapKey(YawAction, EKeys::D);
	Negate(Mapping->MapKey(YawAction, EKeys::A));
	Mapping->MapKey(YawAction, EKeys::Gamepad_RightShoulder);
	Negate(Mapping->MapKey(YawAction, EKeys::Gamepad_LeftShoulder));

	CameraAction = MakeAction(TEXT("IA_Camera"), EInputActionValueType::Boolean);
	Mapping->MapKey(CameraAction, EKeys::C);
	Mapping->MapKey(CameraAction, EKeys::Gamepad_FaceButton_Top);

	TimeForwardAction = MakeAction(TEXT("IA_TimeForward"), EInputActionValueType::Boolean);
	Mapping->MapKey(TimeForwardAction, EKeys::T);
	Mapping->MapKey(TimeForwardAction, EKeys::Gamepad_DPad_Right);

	TimeBackAction = MakeAction(TEXT("IA_TimeBack"), EInputActionValueType::Boolean);
	Mapping->MapKey(TimeBackAction, EKeys::G);
	Mapping->MapKey(TimeBackAction, EKeys::Gamepad_DPad_Left);

	RespawnAction = MakeAction(TEXT("IA_Respawn"), EInputActionValueType::Boolean);
	Mapping->MapKey(RespawnAction, EKeys::R);
	Mapping->MapKey(RespawnAction, EKeys::Gamepad_Special_Right);

	NextSpawnAction = MakeAction(TEXT("IA_NextSpawn"), EInputActionValueType::Boolean);
	Mapping->MapKey(NextSpawnAction, EKeys::N);
	Mapping->MapKey(NextSpawnAction, EKeys::Gamepad_DPad_Up);
}

void AArcadePlanePawn::PawnClientRestart()
{
	Super::PawnClientRestart();
	BuildInput();

	if (APlayerController* PC = Cast<APlayerController>(GetController()))
	{
		if (auto* Subsystem = ULocalPlayer::GetSubsystem<UEnhancedInputLocalPlayerSubsystem>(PC->GetLocalPlayer()))
		{
			Subsystem->AddMappingContext(Mapping, 0);
		}
	}
}

void AArcadePlanePawn::SetupPlayerInputComponent(UInputComponent* PlayerInputComponent)
{
	Super::SetupPlayerInputComponent(PlayerInputComponent);
	BuildInput();

	UEnhancedInputComponent* EIC = CastChecked<UEnhancedInputComponent>(PlayerInputComponent);
	EIC->BindAction(ThrottleAction, ETriggerEvent::Triggered, this, &AArcadePlanePawn::OnThrottle);
	EIC->BindAction(PitchAction, ETriggerEvent::Triggered, this, &AArcadePlanePawn::OnPitch);
	EIC->BindAction(MousePitchAction, ETriggerEvent::Triggered, this, &AArcadePlanePawn::OnMousePitch);
	EIC->BindAction(RollAction, ETriggerEvent::Triggered, this, &AArcadePlanePawn::OnRoll);
	EIC->BindAction(MouseRollAction, ETriggerEvent::Triggered, this, &AArcadePlanePawn::OnMouseRoll);
	EIC->BindAction(YawAction, ETriggerEvent::Triggered, this, &AArcadePlanePawn::OnYaw);
	EIC->BindAction(CameraAction, ETriggerEvent::Started, this, &AArcadePlanePawn::OnToggleCamera);
	EIC->BindAction(TimeForwardAction, ETriggerEvent::Started, this, &AArcadePlanePawn::OnTimeForward);
	EIC->BindAction(TimeBackAction, ETriggerEvent::Started, this, &AArcadePlanePawn::OnTimeBack);
	EIC->BindAction(RespawnAction, ETriggerEvent::Started, this, &AArcadePlanePawn::OnRespawn);
	EIC->BindAction(NextSpawnAction, ETriggerEvent::Started, this, &AArcadePlanePawn::OnNextSpawn);
}

void AArcadePlanePawn::OnThrottle(const FInputActionValue& V) { Flight->AddThrottleInput(V.Get<float>()); }
void AArcadePlanePawn::OnPitch(const FInputActionValue& V) { Flight->AddPitchInput(V.Get<float>()); }
void AArcadePlanePawn::OnMousePitch(const FInputActionValue& V)
{
	// Mouse Y is + when moving forward/up. Inverted = forward pushes the nose down.
	const float Value = V.Get<float>();
	Flight->AddPitchInput(bInvertPitch ? -Value : Value);
}
void AArcadePlanePawn::OnRoll(const FInputActionValue& V) { Flight->AddRollInput(V.Get<float>()); }
void AArcadePlanePawn::OnMouseRoll(const FInputActionValue& V) { Flight->AddRollInput(V.Get<float>()); }
void AArcadePlanePawn::OnYaw(const FInputActionValue& V) { Flight->AddYawInput(V.Get<float>()); }

void AArcadePlanePawn::OnToggleCamera()
{
	const bool bCockpit = !CockpitCamera->IsActive();
	CockpitCamera->SetActive(bCockpit);
	ChaseCamera->SetActive(!bCockpit);
	Fuselage->SetVisibility(!bCockpit);
	Tail->SetVisibility(!bCockpit);
}

void AArcadePlanePawn::AdjustTime(double Hours)
{
	if (const AFlyBayGameMode* GM = GetWorld()->GetAuthGameMode<AFlyBayGameMode>())
	{
		if (ACesiumSunSky* Sky = GM->GetSunSky())
		{
			Sky->SolarTime = FMath::Fmod(Sky->SolarTime + Hours + 24.0, 24.0);
			Sky->UpdateSun();
		}
	}
}

void AArcadePlanePawn::OnTimeForward() { AdjustTime(+0.5); }
void AArcadePlanePawn::OnTimeBack() { AdjustTime(-0.5); }

void AArcadePlanePawn::OnRespawn()
{
	GetWorldTimerManager().ClearTimer(RespawnTimer);
	if (AFlyBayGameMode* GM = GetWorld()->GetAuthGameMode<AFlyBayGameMode>())
	{
		Flight->ResetFlight(GM->SpawnPointToTransform(BayGeo::SpawnPoints()[GM->SpawnIndex]));
	}
}

void AArcadePlanePawn::OnNextSpawn()
{
	if (AFlyBayGameMode* GM = GetWorld()->GetAuthGameMode<AFlyBayGameMode>())
	{
		GM->SpawnIndex = (GM->SpawnIndex + 1) % BayGeo::SpawnPoints().Num();
		OnRespawn();
	}
}

void AArcadePlanePawn::HandleCrash(const FHitResult& Hit)
{
	GetWorldTimerManager().SetTimer(RespawnTimer, this, &AArcadePlanePawn::OnRespawn, RespawnDelay, false);
}

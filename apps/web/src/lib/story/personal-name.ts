/** Léxico orientativo local: no pretende enumerar todos los nombres del mundo. */
const words = (value: string) => new Set(value.split(/\s+/u).filter(Boolean));
export const GIVEN_NAMES = words(
  `ada adan adriana agustin aida alberto alejandro alex alexander alfonso alfredo alicia alonso alvaro amanda amelia amparo ana andrea andres angel angela antonella antonia antonio ariana ariel armando arturo beatriz belen benjamin blanca bruno bryan camila carla carlos carmen carolina catalina cecilia cesar cesia christian clara claudia cristian cristina daniel daniela dario david debora diego dolores dora eduardo elena elian elias elisa elizabeth emilia emiliano emilio emma enrique ernesto esperanza esteban ester eusebio eva fabian facundo fatima federico felipe fernanda fernando fiorella francisca francisco gabriel gabriela gael gian gianna gisela gloria gonzalo graciela guadalupe guillermo gustavo hector helen helena hernan hugo ian ignacio ines irene iris isaac isabel isabella ivan ivo jack jaime james javier jenny jesus joaquin john jorge jose josefa josefina joseph josue juan juana julia julian julio karen karina katia kayla kenji kevin kiara killa laura leandro leo leon leonardo leticia li liam lili liliana lorena lucas lucero lucia luciana luis luisa luz manuel manuela marcela marcelo marcos margarita maria mariana marina mario marta martin mateo matias mauricio mercedes michael miguel mila monica natalia nataly nicolas noe noelia norma octavio olga olivia omar oscar pablo paola patricia paul paula paz pedro pilar rafael ramiro ramon raquel raul rebeca renato ricardo roberto rocio rodrigo romina rosa rosario ruben ruth salvador samuel sandra santiago sara sebastian sergio silvia simon sofia sol soledad susana teresa thiago thomas tomas valentina valeria vanessa veronica vicente victor victoria vilma walter wilson ximena yolanda zoe aaron abel abigail abraham adela adolfo agnes agueda ainhoa aitana aitor alaitz alan alba alberta alejandra alexandra alexia alexis alfonsina alina alma almendra alondra alvarito amadeo amador amalia ambrosio amelie amparo anahi anastasia andrea andreina angelica angelina angelo anibal anita anselmo antonella apolinar apolonia araceli arantxa arcadio ariadna aristides armanda arnaldo artemio asier asuncion augusta augusto aurelia aurelio aurora axel azucena baltasar barbara bartolome basilio bautista begona belinda benedicto benigno benita benito bernabe bernarda bernardo berta bertha beto betsabe betty biel blas bonifacio brenda brigida bruna brunella calixto camilo candela candelaria caridad carina carles carlitos carlota carola casandra casimiro celeste celestino celia celina charo chelo chema chepe chucho cinthia cintia cirilo ciro claudio clemencia clemente clotilde concepcion concha conchita constantino constanza consuelo cornelio crisanto cristobal cuco curro dalia damaris damian dani danilo danna dayana debora delfina delia demetrio diana digna dionisio domingo domitila doris dorotea edelmira edgar edith edmundo edu eladio eleonora eleuterio eliana elisabeth elisea eliseo eloisa eloy elsa elvira elvis emerson emeterio emiliana encarnacion eneko enric epifanio erica erick erik erika ermelinda esmeralda estefania estela esther eufemia eugenia eugenio eulalia eulogio evaristo evelyn ezequiel fabio fabiola fabricio facunda fanny faustino fausto felicia feliciano felicitas felix fermin fidel filomena fina fito flavia flavio flor florencia florencio florentino florinda fortunato franco frida gabino genaro genoveva georgina gerardo german gertrudis gilberto gina giovanna giuliana giuliano gladys gorka goyo graciano gregoria gregorio griselda guido guillermina gumersindo haydee heberto heriberto hermelinda herminia herminio hilaria hilario hilda homero horacio hortensia humberto ignacia iker illari imelda indira ingrid inigo inocencia inocencio inti iratxe irma isaias isidora isidoro isidro ismael israel itzel jacinta jacinto jacobo jaqueline javi jazmin jeremias jeronimo jessica jhon jhonatan jhonny jimena joan joel johanna johnny jonas jonathan jordi josefo josep jovita juancho juanita juanito judith juliana juliano julieta julissa junior justina justino justo karin karla karol kelly kike kimberly laia lalo laureano lazaro leandra leidy leire leonel leonidas leonor leonora leopoldo lidia lina linda lisandro liz lizbeth lluis lola loli lorenza lorenzo loreto lourdes lucha lucho luciano lucila lucinda lucrecia ludovico luisito lupe luzmila macarena magali magaly magdalena maira malena manolito manolo marc marcelina marcelino marcial marco marcos margot mariano maribel maricarmen maricielo mariela marilu marion marisa marisol maritza marlene marta martha marti martina maruja matilda matilde maura mauro maxima maximiliano maximino maximo mayra meche melania melchor melisa melissa memo merce mercha micaela miguelito milagros milena miranda miren miriam mirta misael modesta modesto moises monserrat montse montserrat myriam nacho nadia nahuel nando napoleon narcisa narciso natividad nayeli nayra nazario nelida nelly nelson nemesio nerea nestor nicanor nico nicolasa nicole noemi nora norberto nuria obdulia octavia odette ofelia olegario olimpia orestes oriana oriol orlando osvaldo oswaldo otto ovidio pacha paco pamela panchito pancho patricio patrocinio pau paulina paulino paulo pepa pepe pepito pere perico perla petra petronila piero pili pio placido pol porfirio primitivo priscila prudencio quim quintin quique rafa ramiro ramona reinaldo remedios remigio renata rene renzo reyna reynaldo ricarda rigoberto rita roberta rodolfo rogelio rolando roman romeo romulo roque rosalia rosalinda rosana rosaura rosendo roser rosita roxana roy rudy rufina rufino ruperto sabina sabino samanta samantha sami santi saturnino saul segundo selena serafin serafina sergia servando severino sheila silvana silvano silverio silvestre silvina silvio simeon simona sixto socorro sonia stefany stella sumaq tadeo tania tatiana telmo teodora teodoro teofilo tere teresita tiburcio timoteo tito tobias tomasa tono toto trinidad tupac ubaldo ulises unai ursula valentin valeriano valerio venancio vera verena vicenta violeta virgilio virginia visitacion viviana vladimir walther wayra wendy wicho wilfredo wilmer xavi xavier xiomara xochitl yadira yago yahaira yamila yanina yesenia yessica yoli ysabel yuliana yuri zacarias zaida zenon zoila zulema`,
);
export const SURNAMES = words(
  `aguilar alarcon alvarez arias arroyo ayala benitez blanco bravo caballero cabrera calderon campos cardenas carrasco castillo castro chavez cho cabezas cordova cornejo cortez cruz delgado diaz dominguez espinoza estrada fernandez flores fuentes garcia gil gomez gonzales gonzalez guerrero guzman hernandez herrera huaman huaraca inga inoue jimenez juarez leon lopez luna maldonado marin marquez martinez medina mejia mendez mendoza molina montes morales moreno munoz navarro nunez ochoa olano olivera ortega ortiz osorio pacheco padilla palma paredes pardo paz pena peralta perez pineda pizarro ponce prado quispe quiroz ramirez ramos reyes rios rivera rojas romero ruiz salazar salas salinas sanchez sandoval santana santiago santos silva simeon soto suarez torres valdez valencia vargas vega velasco vera vilchez villanueva zambrano zhang wang smith jones brown o'connor abad acevedo acosta acuna aguilera aguirre alcala alcantara alfaro almeida alonso altamirano alva alvarado amaya anaya ancajima anderson angulo apaza aquino aragon arana aranda arce arellano arevalo arguello armas arnaiz arnao arroyave arteaga asto atencio avila ayala aznar baca badia balderrama ballesteros barboza barea barragan barrera barrientos barrios basurto batista becerra bedoya bejarano beltran benavente benavides bermudez bernal berrios berrocal bianchi bolanos bonilla borja briceno burgos bustamante bustos caceres cahuana calle camacho cano capcha cardona carpio carranza carrillo carrion carvajal casas castaneda castellanos cavero ceballos cervantes cespedes chacon chambi champi chumpitaz chuquihuanca cisneros collado colque condori contreras corcuera cordero coronado coronel corrales correa cortes costa cuadros cuesta cueva cuevas curi davalos davila davis dominguez duarte dubois duenas duran echegaray echevarria echeverria elizalde enriquez escalante escobar escobedo escudero esparza espejo espinosa esquivel etxeberria farfan feijoo ferrandiz ferrari ferreira ferrer figueroa franco frias gallardo gallegos galvan galvez gamarra gamboa gaona garay garmendia garrido godoy goicochea gonzaga granados guevara gutierrez heredia hidalgo hilario hinojosa hurtado ibanez ibarra ibarretxe iglesias iriarte izquierdo jara jaramillo johnson landa lara larra laurent lazo ledesma leiva llanos llerena llorente lorca lozano lujan macedo machuca madrid mallqui mamani manrique marquina martin mateos matos maza medrano melendez melgar menendez merino mesa meza miller miranda molinero monegro monge montalvo montenegro montero montoya mora moran moreau mosquera moya muller murillo najarro navarrete nieto noguera noriega novoa obregon ocampo ojeda oliva olivares oliveira olmos ordonez orellana orozco ortega otero oviedo pajuelo palacios palomino pantoja parra pascual pastor pastrana patino perea pereda pereira pereyra pineiro pinto pons porras portilla portocarrero puente puig quesada quevedo quinones quintana quintanilla quintero quiroga quiros rangel reategui requena retamozo reynoso ribera ricalde rincon riquelme rivadeneira rivas rivero robles roca rocha rodas rodriguez roldan roman rosales rosas rossi rubio russo saavedra saenz salcedo saldana salgado samanez samaniego sanabria santa-cruz santillan sarmiento sastre schmidt schneider segovia segura sepulveda serna serrano sierra sifuentes solano soler solis sosa sotelo souza suarez tafur tapia taylor tejada tello tenorio terrones ticona tito toledo toro torrente trujillo ubillus ugarte ulloa urbina uribe urrutia valdivia valencia valenzuela valera valladares valle vallejo valverde varela vasquez vazquez velarde velasquez velazquez velez vera vidal viera vigil vilas vilca villa villafuerte villalobos villar villareal villarreal villegas weber williams wilson yanez yauri yupanqui zapata zarate zavala zegarra zelada zuniga`,
);
export const NAME_PARTICLES = words(
  "de del la las los da das do dos van von der den di du le bin bint al",
);
const COMPOUND_GIVEN = words(
  "maria-del-carmen maria-del-mar maria-de-los-angeles maria-del-pilar maria-de-las-mercedes maria-del-rosario maria-de-los-dolores",
);
export const AMBIGUOUS_GIVEN = words(
  "luz paz sol esperanza victoria dolores blanca rosa iris gloria salvador santiago leon carmen pilar soledad rosario mercedes flor alma alba aurora perla linda violeta celeste estela concepcion asuncion encarnacion trinidad visitacion natividad candelaria caridad remedios milagros consuelo socorro amparo justo justa segundo modesto benigno candela dalia azucena jazmin esmeralda lucha concha fina pancho cuco lupe pepa charo roque pastor domingo junior primitivo marcial placido felicia inocencia clemencia prudencio abril mora sami franco roman corona",
);
export const NON_PERSON_WORDS = words(
  `ave hola adios gracias perdon oye vaya vamos claro bien mal silencio oscuridad misterio misterios sombra sombras luz luna sol paz guerra amor odio muerte destino noche dia tarde madrugada amanecer atardecer puerta ventana reloj casa cielo mundo historia historias cronicas primavera verano otono invierno universidad banco central nacional municipalidad ministerio gobierno editorial biblioteca hospital colegio escuela restaurante hotel plaza parque puente calle avenida ciudad provincia distrito region pais republica capitulo prologo epilogo parte cuento novela libro final dios hombre mujer muchacho muchacha joven jovenes nino nina anciano anciana feliz triste bueno buena grande pequeno primera segundo tercero durante mientras finalmente entretanto entonces despues ahora antes siempre nunca nada nadie algo alguien todos todas todo toda alguno alguna aqui alli alla donde cuando porque aunque pero mientras además ademas mañana tiempo justicia lluvia viento`,
);
export function lexicalName(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("es");
}
/** Identidad: conserva tildes y ñ; normaliza únicamente Unicode, caja y espacios. */
export function personalIdentity(value: string): string {
  return value.normalize("NFC").toLocaleLowerCase("es").replace(/\s+/gu, " ").trim();
}
export interface PersonalNameParts {
  givenNames: string;
  surnames: string;
  surnameStatus: "probable" | "not-determined";
  basis: string;
}
export function personalNameParts(value: string): PersonalNameParts {
  const surface = value.normalize("NFC").trim().split(/\s+/u),
    normalized = surface.map(lexicalName);
  if (surface.length === 1 && SURNAMES.has(normalized[0]!) && !GIVEN_NAMES.has(normalized[0]!))
    return {
      givenNames: "",
      surnames: surface[0]!,
      surnameStatus: "probable",
      basis: "Posible apellido aislado; el nombre no aparece en esta forma.",
    };
  let given = 0;
  for (let count = Math.min(5, surface.length); count >= 1; count--)
    if (COMPOUND_GIVEN.has(normalized.slice(0, count).join("-"))) {
      given = count;
      break;
    }
  if (!given) while (given < surface.length && isGivenName(normalized[given]!)) given++;
  // Un token que también es apellido no cambia por sí solo un nombre compuesto.
  if (!given && surface.length > 1) {
    let boundary = surface.length;
    while (
      boundary > 1 &&
      (SURNAMES.has(normalized[boundary - 1]!) || NAME_PARTICLES.has(normalized[boundary - 1]!))
    )
      boundary--;
    if (boundary < surface.length)
      return {
        givenNames: surface.slice(0, boundary).join(" "),
        surnames: surface.slice(boundary).join(" "),
        surnameStatus: "probable",
        basis:
          "Apellido del léxico personal tras una forma nominal; requiere confirmación del autor.",
      };
  }
  const surname = given > 0 && given < surface.length ? surface.slice(given).join(" ") : "";
  return {
    givenNames: given ? surface.slice(0, given).join(" ") : surface.length === 1 ? surface[0]! : "",
    surnames: surname,
    surnameStatus: surname ? "probable" : "not-determined",
    basis: surname
      ? "Parte nominal posterior al nombre; requiere confirmación del autor."
      : "El texto no permite separar un apellido con suficiente seguridad.",
  };
}
export function isGivenName(value: string): boolean {
  const parts = lexicalName(value).split(/[-]/u);
  return parts.every((part) => GIVEN_NAMES.has(part));
}
export const CHARACTER_NAME_VERIFICATION_VERSION = "personal-names-3.0";
/** Las sugerencias calculadas por versiones anteriores siguen siendo legibles. */
const READABLE_VERSIONS = new Set([
  CHARACTER_NAME_VERIFICATION_VERSION,
  "personal-names-2.1",
  "personal-names-2.0",
]);
export interface CharacterNameVerification extends PersonalNameParts {
  variants?: string[];
  secondaryEvidence?: {
    sectionId: string;
    sectionTitle: string;
    nameUsed: string;
    excerpt: string;
  }[];
  /** Papel propuesto por presencia en el libro; el autor lo confirma. */
  suggestedRole?: "PROTAGONIST" | "MAIN" | "SECONDARY" | "INCIDENTAL" | "OTHER";
  /** Otros personajes del mismo libro cuyo nombre podría ser un diminutivo o apodo de este. */
  possibleSameAs?: string[];
  algorithm: string;
  forwardMentions: number;
  reverseMentions: number;
  strongPersonalMentions: number;
  ambiguousVariants: string[];
  reasons: string[];
}
/** Lectura defensiva de metadatos persistidos; las sugerencias antiguas quedan identificadas. */
export function readNameVerification(value: unknown): CharacterNameVerification | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const v = value as Record<string, unknown>;
  if (
    typeof v.algorithm !== "string" ||
    !READABLE_VERSIONS.has(v.algorithm) ||
    typeof v.givenNames !== "string" ||
    typeof v.surnames !== "string" ||
    (v.surnameStatus !== "probable" && v.surnameStatus !== "not-determined") ||
    typeof v.basis !== "string" ||
    ![v.forwardMentions, v.reverseMentions, v.strongPersonalMentions].every(
      (x) => typeof x === "number" && Number.isInteger(x) && x >= 0,
    ) ||
    !Array.isArray(v.reasons) ||
    !v.reasons.every((x) => typeof x === "string") ||
    !Array.isArray(v.ambiguousVariants) ||
    !v.ambiguousVariants.every((x) => typeof x === "string")
  )
    return null;
  const variants = Array.isArray(v.variants)
    ? v.variants.filter((x): x is string => typeof x === "string" && x.length <= 160).slice(0, 10)
    : [];
  const secondaryEvidence = Array.isArray(v.secondaryEvidence)
    ? v.secondaryEvidence
        .filter(
          (
            x,
          ): x is { sectionId: string; sectionTitle: string; nameUsed: string; excerpt: string } =>
            !!x &&
            typeof x === "object" &&
            typeof x.sectionId === "string" &&
            /^[a-f0-9-]{36}$/iu.test(x.sectionId) &&
            typeof x.sectionTitle === "string" &&
            typeof x.nameUsed === "string" &&
            x.nameUsed.length <= 160 &&
            typeof x.excerpt === "string",
        )
        .slice(0, 2)
    : [];
  const possibleSameAs = Array.isArray(v.possibleSameAs)
    ? v.possibleSameAs
        .filter((x): x is string => typeof x === "string" && x.length <= 160)
        .slice(0, 5)
    : [];
  const suggestedRole = ["PROTAGONIST", "MAIN", "SECONDARY", "INCIDENTAL"].includes(
    v.suggestedRole as string,
  )
    ? v.suggestedRole
    : "OTHER";
  return {
    ...v,
    variants,
    secondaryEvidence,
    possibleSameAs,
    suggestedRole,
  } as unknown as CharacterNameVerification;
}
